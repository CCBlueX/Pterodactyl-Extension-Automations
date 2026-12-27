<?php

declare(strict_types=1);

namespace Automations\Support;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Rules for the clean files step. Nothing here touches the server; it only decides what a rule means.
 */
final class Cleanup
{
    public const int MAX_PATH = 200;

    public const int MAX_REGEX = 200;

    public const int MAX_DELETE = 5000;

    public const int MAX_DEPTH = 5;

    public const array AGE_KINDS = ['none', 'days', 'hours', 'before'];

    /**
     * A directory inside the server, normalized: absolute, no trailing slash, no dot segments.
     *
     * @throws StepProblem
     */
    public static function directory(mixed $value): string
    {
        $value = is_string($value) ? mb_trim($value) : '';

        if ($value === '' || mb_strlen($value) > self::MAX_PATH || preg_match('/[\x00-\x1F\\\\]/', $value) === 1) {
            throw new StepProblem('Enter a directory path such as /cstrike/logs.');
        }

        if ($value[0] !== '/') {
            throw new StepProblem('Enter the path from the server root, starting with /.');
        }

        $segments = array_values(array_filter(explode('/', $value), static fn (string $segment): bool => $segment !== ''));

        if (in_array('.', $segments, true) || in_array('..', $segments, true)) {
            throw new StepProblem('Directory paths cannot contain . or .. segments.');
        }

        if ($segments === []) {
            throw new StepProblem('Choose a directory inside the server, not the server root.');
        }

        return '/'.implode('/', $segments);
    }

    /**
     * Joins a directory and a path relative to it, for example ('/cstrike/logs', 'old/a.log') gives '/cstrike/logs/old/a.log'.
     */
    public static function join(string $directory, string $relative = ''): string
    {
        return $relative === '' ? $directory : $directory.'/'.$relative;
    }

    /**
     * A file extension without the dot, lowercased, or null when none was given.
     *
     * @throws StepProblem
     */
    public static function extension(mixed $value): ?string
    {
        $value = is_string($value) ? mb_strtolower(mb_trim($value)) : '';

        if (mb_substr($value, 0, 1) === '.') {
            $value = mb_substr($value, 1);
        }

        if ($value === '') {
            return null;
        }

        if (preg_match('/^[a-z0-9]{1,16}$/', $value) !== 1) {
            throw new StepProblem('Enter a file extension such as log.');
        }

        return $value;
    }

    /**
     * A regex the whole filename must match, or null when none was given.
     *
     * @throws StepProblem
     */
    public static function regex(mixed $value): ?string
    {
        $value = is_string($value) ? mb_trim($value) : '';

        if ($value === '') {
            return null;
        }

        if (mb_strlen($value) > self::MAX_REGEX || preg_match('/[\x00-\x1F]/', $value) === 1) {
            throw new StepProblem('Use a regex of up to '.self::MAX_REGEX.' characters on one line.');
        }

        if (@preg_match(self::pattern($value), '') === false) {
            throw new StepProblem('Enter a valid regex.');
        }

        return $value;
    }

    /**
     * @return array{kind: string, value: int|string|null}
     *
     * @throws StepProblem
     */
    public static function age(mixed $value): array
    {
        $value = is_array($value) ? $value : [];
        $kind = is_string($value['kind'] ?? null) ? $value['kind'] : 'none';

        if (in_array($kind, self::AGE_KINDS, true) === false) {
            throw new StepProblem('Choose an age limit.');
        }

        return match ($kind) {
            'days' => ['kind' => 'days', 'value' => self::integer($value['value'] ?? null, 1, 3650, 'Enter between 1 and 3650 days.')],
            'hours' => ['kind' => 'hours', 'value' => self::integer($value['value'] ?? null, 1, 87600, 'Enter between 1 and 87600 hours.')],
            'before' => ['kind' => 'before', 'value' => self::date($value['value'] ?? null)],
            default => ['kind' => 'none', 'value' => null],
        };
    }

    /**
     * Whether a filename matches the rule. A regex must match the whole name, and an extension is compared without case.
     */
    public static function matches(string $name, ?string $extension, ?string $regex): bool
    {
        if ($extension !== null && mb_strtolower(pathinfo($name, PATHINFO_EXTENSION)) !== $extension) {
            return false;
        }

        if ($regex !== null && preg_match(self::pattern($regex), $name) !== 1) {
            return false;
        }

        return true;
    }

    /**
     * Whether a file last modified at the given time is old enough to delete.
     *
     * @param  array{kind: string, value: int|string|null}  $age
     */
    public static function expired(int $modified, int $now, array $age): bool
    {
        return match ($age['kind']) {
            'days' => $modified <= $now - (int) $age['value'] * 86400,
            'hours' => $modified <= $now - (int) $age['value'] * 3600,
            'before' => $modified < self::midnight((string) $age['value']),
            default => true,
        };
    }

    /** The pattern with an unusual delimiter, anchored to the whole name. */
    private static function pattern(string $regex): string
    {
        return "\x01\\A(?:{$regex})\\z\x01u";
    }

    private static function midnight(string $date): int
    {
        return (new DateTimeImmutable($date, new DateTimeZone('UTC')))->getTimestamp();
    }

    /** @throws StepProblem */
    private static function integer(mixed $value, int $min, int $max, string $problem): int
    {
        $value = is_int($value) || is_string($value) ? filter_var($value, FILTER_VALIDATE_INT) : false;

        if ($value === false || $value < $min || $value > $max) {
            throw new StepProblem($problem);
        }

        return $value;
    }

    /** @throws StepProblem */
    private static function date(mixed $value): string
    {
        $date = is_string($value) ? DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC')) : false;

        if ($date === false || $date->format('Y-m-d') !== $value) {
            throw new StepProblem('Enter a date as YYYY-MM-DD.');
        }

        return $value;
    }
}
