<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\Cache;

/**
 * Cache helper based on "version keys" so invalidation works on every
 * cache driver (file / redis / memcached), not just tag-aware drivers.
 *
 * Usage:
 *   $data = AppCache::rememberVersioned('marketplace', 'vendor.5', 60, fn () => ...);
 *   AppCache::bump('marketplace');   // instantly drops the whole group
 */
class AppCache
{
    public static function version(string $group): int
    {
        return (int) Cache::get("ver:{$group}", 1);
    }

    public static function bump(string ...$groups): void
    {
        foreach ($groups as $group) {
            Cache::forever("ver:{$group}", self::version($group) + 1);
        }
    }

    public static function rememberVersioned(string $group, string $key, ?int $ttlSeconds, Closure $callback): mixed
    {
        $fullKey = sprintf('v%d:%s:%s', self::version($group), $group, $key);

        if ($ttlSeconds !== null) {
            return Cache::remember($fullKey, $ttlSeconds, $callback);
        }

        return Cache::sear($fullKey, $callback);
    }
}
