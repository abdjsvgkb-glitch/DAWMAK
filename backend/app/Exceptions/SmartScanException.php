<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Domain exception for Smart Scan confirmation flows. The HTTP status
 * decides how the controller maps the failure; the `reason` tag lets the
 * controller react to rollback/conflict races without comparing messages.
 */
class SmartScanException extends RuntimeException
{
    protected int $httpStatus;

    protected ?string $reason;

    public function __construct(string $message, int $httpStatus = 422, ?string $reason = null)
    {
        parent::__construct($message);
        $this->httpStatus = $httpStatus;
        $this->reason = $reason ?? (string) $httpStatus;
    }

    public function httpStatus(): int
    {
        return $this->httpStatus;
    }

    public function reason(): ?string
    {
        return $this->reason;
    }
}