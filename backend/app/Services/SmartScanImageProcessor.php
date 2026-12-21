<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;

/**
 * SmartScan image preprocessing for Gemini uploads.
 *
 * Guarantees:
 *  - Never upscales: images smaller than MAX_DIMENSION keep their size.
 *  - Downsizes only when the larger edge exceeds MAX_DIMENSION.
 *  - JPEG re-encoded around 80-88 quality; PNG kept as PNG (transparency +
 *    crisp text), never converted.
 *  - The result is validated (filesize > 0 + getimagesize) before being
 *    returned; on any failure the original file is returned untouched.
 *  - Writes to a temp file the caller is expected to delete.
 */
class SmartScanImageProcessor
{
    private const MAX_DIMENSION = 1600;

    private const JPEG_QUALITY = 85;

    /**
     * @return array{path:string,mime:string,width:int,height:int,size_before:int,size_after:int,resized:bool,valid:bool}
     */
    public function process(string $absolutePath): array
    {
        $before = is_file($absolutePath) ? (int) filesize($absolutePath) : 0;
        $passthrough = [
            'path'        => $absolutePath,
            'mime'        => 'image/jpeg',
            'width'       => 0,
            'height'      => 0,
            'size_before' => $before,
            'size_after'  => $before,
            'resized'     => false,
            'valid'       => is_file($absolutePath),
        ];

        // Preserve PNG/JPEG identity even if GD is unavailable and this file
        // must be passed through without preprocessing.
        $originalInfo = $before > 0 ? @getimagesize($absolutePath) : false;
        if ($originalInfo) {
            $passthrough['width'] = (int) $originalInfo[0];
            $passthrough['height'] = (int) $originalInfo[1];
            $passthrough['mime'] = $originalInfo['mime'] ?? $passthrough['mime'];
        }

        if ($before <= 0 || !extension_loaded('gd')) {
            return $passthrough;
        }

        try {
            $info = @getimagesize($absolutePath);
            if (!$info) {
                return $passthrough;
            }

            [$w, $h, $type] = [$info[0], $info[1], $info[2]];
            $passthrough['width'] = $w;
            $passthrough['height'] = $h;
            $passthrough['mime'] = $type === IMAGETYPE_PNG ? 'image/png' : 'image/jpeg';

            if ($type !== IMAGETYPE_JPEG && $type !== IMAGETYPE_PNG) {
                return $passthrough;
            }

            $src = $type === IMAGETYPE_JPEG ? @imagecreatefromjpeg($absolutePath) : @imagecreatefrompng($absolutePath);
            if (!$src) {
                return $passthrough;
            }

            $max = max($w, $h);
            $resized = $max > self::MAX_DIMENSION;
            $nw = $resized ? (int) round($w * (self::MAX_DIMENSION / $max)) : $w;
            $nh = $resized ? (int) round($h * (self::MAX_DIMENSION / $max)) : $h;

            $dst = imagecreatetruecolor($nw, $nh);
            if ($type === IMAGETYPE_PNG) {
                imagealphablending($dst, false);
                imagesavealpha($dst, true);
                $transparent = imagecolorallocatealpha($dst, 0, 0, 0, 127);
                imagefill($dst, 0, 0, $transparent);
            } else {
                $white = imagecolorallocate($dst, 255, 255, 255);
                imagefill($dst, 0, 0, $white);
            }
            imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
            imagedestroy($src);

            $tmp = tempnam(sys_get_temp_dir(), 'dawmak-smartscan-') . ($type === IMAGETYPE_PNG ? '.png' : '.jpg');
            if ($type === IMAGETYPE_PNG) {
                imagepng($dst, $tmp, 9);
                $mime = 'image/png';
            } else {
                imagejpeg($dst, $tmp, self::JPEG_QUALITY);
                $mime = 'image/jpeg';
            }
            imagedestroy($dst);

            $after = (int) @filesize($tmp);
            $valid = $after > 0 && @getimagesize($tmp);

            // Never send something bigger/equal than the original when no
            // resize happened — re-encoding must not bloat payloads.
            if ($valid && !$resized && $after >= $before) {
                @unlink($tmp);

                return $passthrough;
            }

            if (!$valid) {
                @unlink($tmp);

                return $passthrough;
            }

            return [
                'path'        => $tmp,
                'mime'        => $mime,
                'width'       => $nw,
                'height'      => $nh,
                'size_before' => $before,
                'size_after'  => $after,
                'resized'     => $resized,
                'valid'       => true,
            ];
        } catch (\Throwable $e) {
            Log::warning('SmartScan image preprocessing failed', ['error' => $e->getMessage()]);

            return $passthrough;
        }
    }
}
