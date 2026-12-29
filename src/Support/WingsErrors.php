<?php

declare(strict_types=1);

namespace Automations\Support;

use Throwable;

/**
 * Recognizes missing-path errors returned by Wings while listing a directory.
 *
 * Wings can report a missing directory as HTTP 500 (for example,
 * "openat2 logs: file does not exist") rather than HTTP 404.
 */
final class WingsErrors
{
    public static function isMissingDirectory(Throwable $exception): bool
    {
        for ($current = $exception; $current !== null; $current = $current->getPrevious()) {
            if (self::containsMissingPathMessage($current->getMessage())) {
                return true;
            }

            if (! method_exists($current, 'getResponse')) {
                continue;
            }

            try {
                $response = $current->getResponse();

                if (is_object($response) && method_exists($response, 'getBody')
                    && self::containsMissingPathMessage((string) $response->getBody())) {
                    return true;
                }
            } catch (Throwable) {
                // The exception message and its previous exceptions remain available.
            }
        }

        return false;
    }

    private static function containsMissingPathMessage(string $message): bool
    {
        $message = mb_strtolower($message);

        foreach (['file does not exist', 'no such file or directory', 'directory does not exist'] as $needle) {
            if (str_contains($message, $needle)) {
                return true;
            }
        }

        return false;
    }
}
