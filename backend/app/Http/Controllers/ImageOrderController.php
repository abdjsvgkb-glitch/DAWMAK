<?php

namespace App\Http\Controllers;

use App\Services\OcrExtractionService;
use App\Services\SmartScanService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;

class ImageOrderController extends Controller
{
    protected $ocrService;
    protected $smartScanService;

    public function __construct(OcrExtractionService $ocrService, SmartScanService $smartScanService)
    {
        $this->ocrService = $ocrService;
        $this->smartScanService = $smartScanService;
    }

    public function smartScan(Request $request)
    {
        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg,webp|max:10240',
            'scan_type' => 'nullable|in:prescription,invoice,purchase_invoice,inventory,sales_receipt',
        ]);

        $scanType = $request->input('scan_type', 'prescription');
        $path = $request->file('image')->store('ocr-images', 'public');

        try {
            $user = Auth::user();
            $result = $this->smartScanService->scan(
                $path,
                $scanType,
                (int) $user->id,
                (string) $user->role
            );

            return response()->json($result);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'تعذر تحليل الصورة: ' . $e->getMessage(),
            ], 500);
        } finally {
            Storage::disk('public')->delete($path);
        }
    }

    public function uploadAndExtract(Request $request)
    {
        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg|max:10240',
        ]);

        try {
            $path = $request->file('image')->store('ocr-images', 'public');
            
            $matchedProducts = $this->ocrService->extractAndMatch($path);

            Storage::disk('public')->delete($path);

            return response()->json([
                'success' => true,
                'products' => $matchedProducts,
                'extracted_text' => $this->ocrService->getLastExtractedText(),
                'engine' => $this->ocrService->getLastEngine(),
                'message' => 'Image processed successfully'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to process image: ' . $e->getMessage()
            ], 500);
        }
    }

    public function ocr(Request $request)
    {
        set_time_limit(240);

        $request->validate([
            'image' => 'required|string',
        ]);

        try {
            $image = $request->image;

            if (preg_match('/^data:image\/([a-z]+);base64,(.+)$/i', $image, $matches)) {
                $extension = $matches[1] === 'jpeg' ? 'jpg' : $matches[1];
                $image = $matches[2];
            } else {
                $extension = 'jpg';
            }

            $decoded = base64_decode($image, true);
            if ($decoded === false) {
                return response()->json(['success' => false, 'message' => 'صورة غير صالحة.'], 422);
            }

            $path = 'ocr-images/ocr-' . uniqid() . '.' . $extension;
            Storage::disk('public')->put($path, $decoded);

            $text = $this->ocrService->extractText($path);

            Storage::disk('public')->delete($path);

            return response()->json([
                'success' => true,
                'text' => $text,
                'engine' => $this->ocrService->getLastEngine(),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to process image: ' . $e->getMessage()
            ], 500);
        }
    }
}
