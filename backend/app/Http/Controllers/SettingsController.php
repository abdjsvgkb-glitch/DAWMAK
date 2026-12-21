<?php

namespace App\Http\Controllers;

use App\Models\Setting;
use App\Support\AppCache;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class SettingsController extends Controller
{
    public function getUsdRate()
    {
        $rate = AppCache::rememberVersioned('settings', 'usd_rate', null, function () {
            return (float) Setting::get('usd_to_iqd_rate', '1500');
        });

        return response()->json([
            'success' => true,
            'rate' => $rate
        ]);
    }

    public function setUsdRate(Request $request)
    {
        // Global rate: it also drives subscription prices.
        if (!\App\Services\AdminAuthorization::isFullAdmin($request->user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validator = Validator::make($request->all(), [
            'rate' => 'required|numeric|min:500|max:10000'
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'errors' => $validator->errors()
            ], 422);
        }

        Setting::set('usd_to_iqd_rate', (string) $request->rate);
        AppCache::bump('settings');

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث سعر الدولار بنجاح',
            'rate' => (float) $request->rate
        ]);
    }

    // Public: get upgrade page settings (plans, whatsapp)
    public function getUpgradeSettings()
    {
        return response()->json([
            'whatsapp' => Setting::get('upgrade_whatsapp', ''),
            'plans' => [
                'basic' => [
                    'price' => Setting::get('plan_basic_price', '5'),
                    'limit' => Setting::get('plan_basic_limit', '500'),
                ],
                'pro' => [
                    'price' => Setting::get('plan_pro_price', '15'),
                    'limit' => Setting::get('plan_pro_limit', 'unlimited'),
                    'yearly_discount' => Setting::get('plan_pro_yearly_discount', '10'),
                ],
                'enterprise' => [
                    'price' => Setting::get('plan_enterprise_price', '35'),
                    'limit' => Setting::get('plan_enterprise_limit', 'unlimited'),
                ],
            ],
        ]);
    }

    // Admin: update upgrade settings
    public function updateUpgradeSettings(Request $request)
    {
        if (!\App\Services\AdminAuthorization::isFullAdmin(\Illuminate\Support\Facades\Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $data = $request->all();

        if (isset($data['whatsapp'])) {
            Setting::set('upgrade_whatsapp', $data['whatsapp']);
        }
        if (isset($data['plans'])) {
            $plans = $data['plans'];
            if (isset($plans['basic'])) {
                if (isset($plans['basic']['price'])) Setting::set('plan_basic_price', $plans['basic']['price']);
                if (isset($plans['basic']['limit'])) Setting::set('plan_basic_limit', $plans['basic']['limit']);
            }
            if (isset($plans['pro'])) {
                if (isset($plans['pro']['price'])) Setting::set('plan_pro_price', $plans['pro']['price']);
                if (isset($plans['pro']['limit'])) Setting::set('plan_pro_limit', $plans['pro']['limit']);
                if (isset($plans['pro']['yearly_discount'])) Setting::set('plan_pro_yearly_discount', $plans['pro']['yearly_discount']);
            }
            if (isset($plans['enterprise'])) {
                if (isset($plans['enterprise']['price'])) Setting::set('plan_enterprise_price', $plans['enterprise']['price']);
                if (isset($plans['enterprise']['limit'])) Setting::set('plan_enterprise_limit', $plans['enterprise']['limit']);
            }
        }

        return response()->json(['message' => 'تم حفظ الإعدادات']);
    }
}
