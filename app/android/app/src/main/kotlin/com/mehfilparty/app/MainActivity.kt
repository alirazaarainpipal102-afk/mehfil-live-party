package com.mehfilparty.app

import android.content.Intent
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mehfil/voice_service").setMethodCallHandler { call, result ->
            val intent = Intent(this, VoiceService::class.java)
            try {
                when (call.method) {
                    "start" -> { ContextCompat.startForegroundService(this, intent); result.success(null) }
                    "stop" -> { stopService(intent); result.success(null) }
                    else -> result.notImplemented()
                }
            } catch (e: RuntimeException) {
                result.error("voice_service", e.message, null)
            }
        }
    }
}
