<?php

namespace App\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\Request;

/**
 * Append-only audit logging for sensitive admin operations.
 */
class AuditLogger
{
    /**
     * @param string      $action   e.g. 'user.suspend', 'subscription.extend'
     * @param string|null $targetType e.g. 'user', 'subscription', 'payment'
     * @param int|null    $targetId
     * @param string|null $targetLabel human readable label
     * @param array       $metadata
     * @param object|null $actor    authenticated user (defaults to request user)
     */
    public static function log(
        string $action,
        ?string $targetType = null,
        ?int $targetId = null,
        ?string $targetLabel = null,
        array $metadata = [],
        $actor = null
    ): AuditLog {
        $actor = $actor ?? auth()->user();

        $ip = null;
        $server = Request::server();
        if (is_array($server)) {
            $ip = $server['REMOTE_ADDR'] ?? null;
        }
        if (!$ip && function_exists('request')) {
            $ip = request()->ip();
        }

        return AuditLog::create([
            'actor_id' => $actor?->id,
            'actor_role' => $actor?->role,
            'actor_name' => $actor?->name,
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'target_label' => $targetLabel,
            'metadata' => $metadata ?: null,
            'ip' => $ip,
        ]);
    }
}
