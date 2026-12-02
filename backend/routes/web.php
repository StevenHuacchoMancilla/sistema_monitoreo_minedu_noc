<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;

Route::get('/', function () {
    return view('welcome');
});

// Si las fotos se mueven fuera de storage/app/public (EVIDENCE_ROOT), esta ruta las sigue sirviendo.
// Mientras sigan en la carpeta pública, el archivo estático responde antes que esta ruta.
Route::get('/storage/ticket-evidence/{incident}/{file}', function (string $incident, string $file) {
    $path = 'ticket-evidence/'.$incident.'/'.$file;
    $disk = Storage::disk('evidence');
    abort_unless($disk->exists($path), 404);

    return $disk->response($path);
})->where(['incident' => '[0-9]+', 'file' => '[A-Za-z0-9._-]+']);
