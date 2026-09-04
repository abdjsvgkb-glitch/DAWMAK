<?php

use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment('You are amazing!');
})->purpose('Display an inspiring quote');
