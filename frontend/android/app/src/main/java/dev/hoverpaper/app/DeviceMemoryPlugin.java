package dev.hoverpaper.app;

import android.app.ActivityManager;
import android.content.Context;
import android.os.StatFs;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 무엇: 기기의 전체 메모리와 앱 저장 공간의 남은 크기.
 * 왜: 폰 모델을 고를 수 있는지, 받을 자리가 있는지 알아야 하는데 공식 Device 플러그인에는 없다.
 */
@CapacitorPlugin(name = "DeviceMemory")
public class DeviceMemoryPlugin extends Plugin {

    @PluginMethod
    public void info(PluginCall call) {
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ((ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(memory);
        JSObject result = new JSObject();
        result.put("totalBytes", memory.totalMem);
        result.put("freeBytes", new StatFs(getContext().getFilesDir().getPath()).getAvailableBytes());
        call.resolve(result);
    }
}
