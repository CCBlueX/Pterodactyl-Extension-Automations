<?php

declare(strict_types=1);

namespace Automations\Tests\Unit;

use Automations\Support\Cleanup;
use InvalidArgumentException;
use Automations\Support\StepProblem;
use Automations\Support\Steps;
use PHPUnit\Framework\TestCase;

final class CleanupTest extends TestCase
{
    private const int DAY = 86400;

    public function test_directories_are_normalized(): void
    {
        $this->assertSame('/cstrike/logs', Cleanup::directory('/cstrike/logs/'));
        $this->assertSame('/a/b', Cleanup::directory('//a//b'));
        $this->assertSame('/cstrike/logs', Cleanup::directory('  /cstrike/logs  '));
    }

    public function test_unsafe_directories_are_refused(): void
    {
        foreach (['cstrike/logs', '/', '/', '/a/../b', '/a/./b', "/a\x00b", '/a\\b', '', '/'.str_repeat('a', Cleanup::MAX_PATH)] as $path) {
            $this->assertProblem(static fn () => Cleanup::directory($path), "directory {$path}");
        }
    }

    public function test_extensions_are_normalized(): void
    {
        $this->assertSame('log', Cleanup::extension('.LOG'));
        $this->assertSame('log', Cleanup::extension(' log '));
        $this->assertNull(Cleanup::extension(''));
        $this->assertNull(Cleanup::extension(null));
        $this->assertProblem(static fn () => Cleanup::extension('tar.gz'), 'a compound extension');
        $this->assertProblem(static fn () => Cleanup::extension('*'), 'a wildcard');
    }

    public function test_regexes_are_checked_when_saved(): void
    {
        $this->assertSame('error_.*', Cleanup::regex('error_.*'));
        $this->assertNull(Cleanup::regex(''));
        $this->assertProblem(static fn () => Cleanup::regex('error_('), 'an unbalanced group');
        $this->assertProblem(static fn () => Cleanup::regex("a\x01b"), 'a control character');
        $this->assertProblem(static fn () => Cleanup::regex(str_repeat('a', Cleanup::MAX_REGEX + 1)), 'a long pattern');
    }

    public function test_a_regex_must_match_the_whole_filename(): void
    {
        $this->assertTrue(Cleanup::matches('error_2026.log', null, 'error_.*\.log'));
        $this->assertFalse(Cleanup::matches('old_error_2026.log', null, 'error_.*\.log'));
        $this->assertFalse(Cleanup::matches('error_2026.log.bak', null, 'error_.*\.log'));
    }

    public function test_extension_and_regex_must_both_match(): void
    {
        $this->assertTrue(Cleanup::matches('Server.LOG', 'log', null));
        $this->assertFalse(Cleanup::matches('server.txt', 'log', null));
        $this->assertTrue(Cleanup::matches('error_1.log', 'log', 'error_.*'));
        $this->assertFalse(Cleanup::matches('info_1.log', 'log', 'error_.*'));
    }

    public function test_age_limits_are_checked_against_the_modified_time(): void
    {
        $now = self::DAY * 30;

        $this->assertTrue(Cleanup::expired($now - 7 * self::DAY, $now, ['kind' => 'days', 'value' => 7]));
        $this->assertFalse(Cleanup::expired($now - 6 * self::DAY, $now, ['kind' => 'days', 'value' => 7]));
        $this->assertTrue(Cleanup::expired($now - 3 * 3600, $now, ['kind' => 'hours', 'value' => 3]));
        $this->assertFalse(Cleanup::expired($now - 2 * 3600, $now, ['kind' => 'hours', 'value' => 3]));
        $this->assertTrue(Cleanup::expired(self::DAY * 2, $now, ['kind' => 'before', 'value' => '1970-01-04']));
        $this->assertFalse(Cleanup::expired(self::DAY * 3, $now, ['kind' => 'before', 'value' => '1970-01-04']));
        $this->assertTrue(Cleanup::expired(0, $now, ['kind' => 'none', 'value' => null]));
    }

    public function test_age_limits_are_validated(): void
    {
        $this->assertSame(['kind' => 'days', 'value' => 7], Cleanup::age(['kind' => 'days', 'value' => '7']));
        $this->assertSame(['kind' => 'none', 'value' => null], Cleanup::age(null));
        $this->assertProblem(static fn () => Cleanup::age(['kind' => 'days', 'value' => 0]), 'zero days');
        $this->assertProblem(static fn () => Cleanup::age(['kind' => 'weeks', 'value' => 1]), 'an unknown unit');
        $this->assertProblem(static fn () => Cleanup::age(['kind' => 'before', 'value' => '2026-02-30']), 'an impossible date');
        $this->assertProblem(static fn () => Cleanup::age(['kind' => 'before', 'value' => '27/12/2026']), 'a date in another format');
    }

    public function test_clean_files_steps_are_validated_when_saved(): void
    {
        $base = ['type' => 'clean_files', 'directory' => '/cstrike/logs', 'mode' => 'matching', 'extension' => 'log'];

        $saved = Steps::normalize([$base], false, static fn (): ?string => null);
        $this->assertEqualsCanonicalizing(['file.delete', 'file.read'], Steps::permissions($saved));

        $this->assertNormalizeRefused([array_merge($base, ['extension' => null])], 'Choose a file extension, a regex, or both.');
        $this->assertNormalizeRefused([['type' => 'clean_files', 'directory' => '/', 'mode' => 'matching', 'extension' => 'log']], 'Choose a directory inside the server');
        $this->assertNormalizeRefused([['type' => 'clean_files', 'directory' => '/cstrike', 'mode' => 'entire']], 'Type /cstrike to confirm');
        $this->assertNormalizeRefused([['type' => 'clean_files', 'directory' => '/cstrike', 'mode' => 'entire', 'extension' => 'log', 'confirm' => '/cstrike']], 'clear the extension and regex');
    }

    public function test_an_entire_directory_needs_a_typed_confirmation_unless_it_is_a_dry_run(): void
    {
        $entire = ['type' => 'clean_files', 'directory' => '/cstrike/demos', 'mode' => 'entire'];

        $this->assertCount(1, Steps::normalize([$entire + ['dry_run' => true]], false, static fn (): ?string => null));
        $this->assertCount(1, Steps::normalize([$entire + ['confirm' => '/cstrike/demos']], false, static fn (): ?string => null));
        $this->assertNormalizeRefused([$entire + ['confirm' => '/cstrike']], 'Type /cstrike/demos to confirm');
    }

    private function assertProblem(callable $call, string $case): void
    {
        try {
            $call();
        } catch (StepProblem) {
            $this->addToAssertionCount(1);

            return;
        }

        $this->fail("Expected {$case} to be refused.");
    }

    /** @param list<array<string, mixed>> $steps */
    private function assertNormalizeRefused(array $steps, string $message): void
    {
        try {
            Steps::normalize($steps, false, static fn (): ?string => null);
        } catch (InvalidArgumentException $exception) {
            $this->assertStringContainsString($message, $exception->getMessage());

            return;
        }

        $this->fail("Expected the steps to be refused: {$message}");
    }
}
