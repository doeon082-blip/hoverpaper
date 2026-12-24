package dev.hoverpaper.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceMemoryPlugin.class); // super.onCreate보다 먼저 해야 화면에서 부를 수 있다.
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
