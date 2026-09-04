<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Task extends Model
{
    protected $fillable = ['admin_id', 'worker_id', 'title', 'description', 'status'];

    public function admin()
    {
        return $this->belongsTo(User::class, 'admin_id');
    }

    public function worker()
    {
        return $this->belongsTo(User::class, 'worker_id');
    }

    public function events()
    {
        return $this->hasMany(OrderEvent::class);
    }
}
