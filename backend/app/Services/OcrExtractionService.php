<?php

namespace App\Services;

use App\Models\Product;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class OcrExtractionService
{
    private string $lastExtractedText = '';
    private string $lastEngine = 'none';

    public function extractAndMatch(string $imagePath)
    {
        $text = $this->extractText($imagePath);
        $terms = $this->termsFromText($text);

        Log::info('OCR extraction completed', [
            'engine' => $this->lastEngine,
            'text_length' => mb_strlen($text),
            'matched_terms_count' => count($terms),
        ]);

        if (empty($terms)) {
            return collect();
        }

        return Product::query()
            ->where('user_id', Auth::id())
            ->where('quantity', '>', 0)
            ->where(function ($query) use ($terms) {
                foreach ($terms as $term) {
                    $query->orWhere('name', 'like', "%{$term}%")
                        ->orWhere('scientific_name', 'like', "%{$term}%")
                        ->orWhere('barcode', 'like', "%{$term}%");
                }
            })
            ->with('user')
            ->limit(30)
            ->get()
            ->unique('id')
            ->values();
    }

    public function getLastExtractedText(): string
    {
        return $this->lastExtractedText;
    }

    public function getLastEngine(): string
    {
        return $this->lastEngine;
    }

    public function extractText(string $imagePath): string
    {
        $absolutePath = storage_path('app/public/' . $imagePath);
        $preprocessed = $this->preprocessImage($absolutePath);

        $geminiText = $this->extractWithGemini($preprocessed ?: $absolutePath);
        if ($geminiText !== '') {
            $this->cleanTempFile($preprocessed);
            $this->lastEngine = 'gemini';
            $this->lastExtractedText = $geminiText;
            return $geminiText;
        }

        $tesseractText = $this->extractWithTesseract($preprocessed ?: $absolutePath);
        $this->cleanTempFile($preprocessed);

        if ($tesseractText !== '') {
            // Also run on original for comparison, take longer result
            $originalText = $this->extractWithTesseract($absolutePath);
            $bestText = mb_strlen($tesseractText) >= mb_strlen($originalText) ? $tesseractText : $originalText;

            $this->lastEngine = 'tesseract';
            $this->lastExtractedText = $bestText;
            return $bestText;
        }

        $this->lastEngine = 'none';
        $this->lastExtractedText = '';
        return '';
    }

    private function cleanTempFile(?string $path): void
    {
        if ($path && is_file($path)) {
            @unlink($path);
        }
    }

    /**
     * Preprocess image for better OCR: grayscale, contrast, scale up, sharpen.
     */
    private function preprocessImage(string $absolutePath): ?string
    {
        if (!is_file($absolutePath) || !extension_loaded('gd')) {
            return null;
        }

        try {
            $info = getimagesize($absolutePath);
            if (!$info) return null;

            [$w, $h, $type] = [$info[0], $info[1], $info[2]];
            if ($type !== IMAGETYPE_JPEG && $type !== IMAGETYPE_PNG) return null;

            $src = $type === IMAGETYPE_JPEG ? @imagecreatefromjpeg($absolutePath) : @imagecreatefrompng($absolutePath);
            if (!$src) return null;

            // Scale up 3x for small text (< 1000px width)
            $scale = $w < 1000 ? 3 : 2;
            $nw = (int)($w * $scale);
            $nh = (int)($h * $scale);
            $scaled = imagecreatetruecolor($nw, $nh);
            imagecopyresampled($scaled, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
            imagedestroy($src);

            // Grayscale
            imagefilter($scaled, IMG_FILTER_GRAYSCALE);

            // Increase contrast significantly for binarization-like effect
            imagefilter($scaled, IMG_FILTER_CONTRAST, -50);

            // Brighten slightly
            imagefilter($scaled, IMG_FILTER_BRIGHTNESS, 10);

            // Edge enhancement (sharpen via convolution)
            $sharpMatrix = [[0, -1, 0], [-1, 5, -1], [0, -1, 0]];
            $divisor = 1;
            $offset = 0;
            imageconvolution($scaled, $sharpMatrix, $divisor, $offset);

            // Save as high-quality PNG
            $tempPath = dirname($absolutePath) . '/preproc_' . basename($absolutePath);
            imagepng($scaled, $tempPath, 0);
            imagedestroy($scaled);

            return $tempPath;
        } catch (\Throwable $e) {
            Log::warning('Image preprocessing failed', ['error' => $e->getMessage()]);
            return null;
        }
    }

    private function extractWithGemini(string $absolutePath): string
    {
        $apiKey = trim((string) config('services.gemini.key', ''));
        if ($apiKey === '' || str_contains($apiKey, 'ضع_') || !is_file($absolutePath)) {
            return '';
        }

        try {
            $mime = mime_content_type($absolutePath) ?: 'image/png';
            $base64 = base64_encode((string) file_get_contents($absolutePath));

            $response = Http::timeout(20)
                ->withHeaders([
                    'Content-Type' => 'application/json',
                    'x-goog-api-key' => $apiKey,
                ])
                ->post('https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode((string) config('services.gemini.model', 'gemini-3.6-flash')) . ':generateContent', [
                    'contents' => [[
                        'role' => 'user',
                        'parts' => [
                            ['text' => 'اقرأ الصورة بعناية واستخرج كل الأدوية أو العلاجات المكتوبة. ابحث عن أسماء الأدوية العربية والإنجليزية، الباركودات، الكميات، الأسعار، وتواريخ الصلاحية. هذه الصورة هي فاتورة أو وصفة طبية. أعد كل النص كما هو بدون شرح أو تحليل.'],
                            ['inline_data' => [
                                'mime_type' => $mime,
                                'data' => $base64,
                            ]],
                        ],
                    ]],
                    'generationConfig' => [
                        'temperature' => 0.1,
                        'maxOutputTokens' => 2048,
                    ],
                ]);

            if (!$response->successful()) {
                Log::warning('Gemini OCR failed', ['status' => $response->status(), 'body' => $response->body()]);
                return '';
            }

            return trim((string) data_get($response->json(), 'candidates.0.content.parts.0.text', ''));
        } catch (\Throwable $e) {
            Log::warning('Gemini OCR exception', ['error' => $e->getMessage()]);
            return '';
        }
    }

    private function extractWithTesseract(string $absolutePath): string
    {
        if (!$this->hasTesseract() || !is_file($absolutePath)) {
            return '';
        }

        $tesseractBin = $this->getTesseractBinary();
        $devNull = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';

        // Try different PSM x OEM combinations
        $psmModes = [4, 6, 3, 11, 1];
        $oemModes = [3, 1]; // 3 = both, 1 = LSTM only
        $results = [];

        foreach ($psmModes as $psm) {
            foreach ($oemModes as $oem) {
                $command = $tesseractBin . ' ' . escapeshellarg($absolutePath) . ' stdout -l ara+eng --psm ' . $psm . ' --oem ' . $oem . ' -c tessedit_do_invert=0 2>' . $devNull;
                $result = trim((string) shell_exec($command));
                if ($result !== '') {
                    $results[] = $result;
                }
                // If we got a substantial result, don't try more OEM modes for this PSM
                if (mb_strlen($result) > 30) break;
            }
            // Stop if we already have at least one good result (> 80 chars)
            if (!empty($results) && mb_strlen($results[0]) > 80) break;
        }

        if (empty($results)) return '';

        // Merge: deduplicate lines across all results, keep order
        $allLines = [];
        foreach ($results as $r) {
            foreach (explode("\n", $r) as $line) {
                $line = trim($line);
                if ($line !== '' && !in_array($line, $allLines)) {
                    $allLines[] = $line;
                }
            }
        }

        return implode("\n", $allLines);
    }

    private function getTesseractBinary(): string
    {
        if (PHP_OS_FAMILY === 'Windows') {
            $candidates = [
                'C:\\Program Files\\Tesseract-OCR\\tesseract.exe',
                'C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe',
                getenv('LOCALAPPDATA') . '\\Programs\\Tesseract-OCR\\tesseract.exe',
            ];
            foreach ($candidates as $c) {
                if (is_file($c)) return '"' . $c . '"';
            }
        }
        return 'tesseract';
    }

    private function hasTesseract(): bool
    {
        $which = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
        $devNull = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
        $found = trim((string) shell_exec($which . ' tesseract 2>' . $devNull));
        if ($found !== '') return true;

        // Check common Windows installation paths
        $commonPaths = [
            'C:\\Program Files\\Tesseract-OCR\\tesseract.exe',
            'C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe',
            getenv('LOCALAPPDATA') . '\\Programs\\Tesseract-OCR\\tesseract.exe',
        ];
        foreach ($commonPaths as $path) {
            if (is_file($path)) {
                $dir = dirname($path);
                putenv("PATH=" . $dir . PATH_SEPARATOR . getenv('PATH'));
                return true;
            }
        }

        return false;
    }

    public function termsFromText(string $text): array
    {
        // Normalize Unicode punctuation to ASCII spaces
        $text = preg_replace('/[\x{2013}\x{2014}\x{2018}\x{2019}\x{201C}\x{201D}\x{2022}\x{2026}\x{FEFF}]/u', ' ', $text);
        // Keep only letters, numbers, spaces, hyphens, dots, slashes
        $text = preg_replace('/[^\p{L}\p{N}\s\-\.,\/\(\)]/u', ' ', $text);
        // Collapse multiple spaces
        $text = preg_replace('/\s+/u', ' ', $text);
        $text = trim($text);

        // Split into words
        $words = $text !== '' ? preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY) : [];
        $terms = [];
        $seen = [];

        // Noise words to filter out
        $noise = ['capsules', 'capsule', 'tablets', 'tablet', 'mg', 'ml', 'gm', 'g', 'mcg', 'iu', 'mEq',
                  'antibiotic', 'قطعة', 'حبة', 'كبسول', 'ملغ', 'مل', 'غ', 'مكغ', 'علبة', 'شريط'];

        foreach ($words as $word) {
            $word = trim($word);
            $lower = mb_strtolower($word);
            if ($word === '' || isset($seen[$lower])) continue;
            if (in_array($lower, $noise)) continue;

            // Barcodes (6+ digits)
            if (preg_match('/^\d{6,20}$/', $word)) {
                $seen[$lower] = true;
                $terms[] = $word;
                continue;
            }

            // Pure letter words >= 2 chars
            if (preg_match('/^[\p{L}]{2,}$/u', $word)) {
                $seen[$lower] = true;
                $terms[] = $word;
                continue;
            }

            // Mixed letter+number (e.g. "Panadol500", "500mg")
            if (preg_match('/^[\p{L}\p{N}]{3,}$/u', $word) && preg_match('/\p{L}/u', $word) && preg_match('/\p{N}/u', $word)) {
                // Clean trailing numbers to get the base name
                $base = preg_replace('/\d+$/u', '', $word);
                if (mb_strlen($base) >= 2 && !isset($seen[mb_strtolower($base)])) {
                    $seen[mb_strtolower($base)] = true;
                    $terms[] = $base;
                }
                $seen[$lower] = true;
                $terms[] = $word;
                continue;
            }
        }

        // Build 2-3 word phrases from consecutive relevant words
        $relevant = array_filter($words, function ($w) use ($noise) {
            $lower = mb_strtolower($w);
            return mb_strlen($w) >= 2 && !in_array($lower, $noise) && !preg_match('/^\d{1,5}$/', $w);
        });
        $relevant = array_values($relevant);

        for ($i = 0; $i < count($relevant); $i++) {
            if ($i + 1 < count($relevant)) {
                $phrase = $relevant[$i] . ' ' . $relevant[$i + 1];
                $lowerPhrase = mb_strtolower($phrase);
                if (mb_strlen($phrase) >= 5 && !isset($seen[$lowerPhrase])) {
                    $seen[$lowerPhrase] = true;
                    $terms[] = $phrase;
                }
            }
            if ($i + 2 < count($relevant)) {
                $phrase = $relevant[$i] . ' ' . $relevant[$i + 1] . ' ' . $relevant[$i + 2];
                $lowerPhrase = mb_strtolower($phrase);
                if (mb_strlen($phrase) >= 8 && !isset($seen[$lowerPhrase])) {
                    $seen[$lowerPhrase] = true;
                    $terms[] = $phrase;
                }
            }
        }

        return $terms;
    }
}
