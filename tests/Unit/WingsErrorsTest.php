<?php

declare(strict_types=1);

namespace Automations\Tests\Unit;

use Automations\Support\WingsErrors;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class WingsErrorsTest extends TestCase
{
    public function test_it_recognizes_the_wings_openat2_missing_directory_error(): void
    {
        $this->assertTrue(WingsErrors::isMissingDirectory(new RuntimeException('openat2 logs: file does not exist')));
    }

    public function test_it_recognizes_missing_directory_errors_in_previous_exceptions(): void
    {
        $cause = new RuntimeException('openat2 logs: file does not exist');
        $exception = new RuntimeException('Wings returned HTTP 500', previous: $cause);

        $this->assertTrue(WingsErrors::isMissingDirectory($exception));
    }

    public function test_it_does_not_classify_other_wings_errors_as_missing_directories(): void
    {
        $this->assertFalse(WingsErrors::isMissingDirectory(new RuntimeException('permission denied')));
        $this->assertFalse(WingsErrors::isMissingDirectory(new RuntimeException('connection refused')));
    }
}
