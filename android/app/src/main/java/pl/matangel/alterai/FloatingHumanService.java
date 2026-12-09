package pl.matangel.alterai;

import android.animation.ValueAnimator;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.core.app.NotificationCompat;
import androidx.core.graphics.drawable.RoundedBitmapDrawable;
import androidx.core.graphics.drawable.RoundedBitmapDrawableFactory;

import com.getcapacitor.JSObject;

/**
 * Usługa pierwszoplanowa utrzymująca pływające okno ALTER nad innymi aplikacjami.
 * Przeciąganie: przesuwa głowę. Dotknięcie: otwiera ALTER i zaczyna rozmowę.
 * Przytrzymanie: minimalizuje do małej ikony / przywraca. Powiadomienie: wycisz, zamknij.
 */
public class FloatingHumanService extends Service {
    static final String ACTION_SHOW = "pl.matangel.alterai.SHOW";
    static final String ACTION_MUTE = "pl.matangel.alterai.MUTE";
    static final String ACTION_CLOSE = "pl.matangel.alterai.CLOSE";
    static final String ACTION_MINI = "pl.matangel.alterai.MINI";
    private static final String CHANNEL = "alter-floating";
    private static final int NOTIF_ID = 4711;

    static volatile boolean running = false;
    private static FloatingHumanService self;

    private WindowManager wm;
    private FrameLayout root;
    private ImageView face;
    private WindowManager.LayoutParams lp;
    private GradientDrawable ring;
    private ValueAnimator pulse;
    private int sizeDp = 150;
    private boolean mini = false;
    private boolean muted = false;
    private String state = "idle";

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        self = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startAsForeground();
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_CLOSE.equals(action)) {
            FloatingHumanPlugin.emit("bubbleClosed", null);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_MUTE.equals(action)) {
            muted = !muted;
            JSObject d = new JSObject();
            d.put("muted", muted);
            FloatingHumanPlugin.emit("bubbleMute", d);
            startAsForeground();
            return START_STICKY;
        }
        if (ACTION_MINI.equals(action)) {
            toggleMini();
            return START_STICKY;
        }
        if (intent != null) sizeDp = intent.getIntExtra("size", sizeDp);
        String image = intent != null ? intent.getStringExtra("image") : null;
        showBubble(image);
        running = true;
        return START_STICKY;
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private void startAsForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "ALTER — pływające okno", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Informacja, że głowa ALTER jest widoczna nad innymi aplikacjami");
            nm.createNotificationChannel(ch);
        }
        int pf = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 1, open, pf);
        PendingIntent mutePi = PendingIntent.getService(this, 2, new Intent(this, FloatingHumanService.class).setAction(ACTION_MUTE), pf);
        PendingIntent closePi = PendingIntent.getService(this, 3, new Intent(this, FloatingHumanService.class).setAction(ACTION_CLOSE), pf);
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_alter)
                .setContentTitle("ALTER jest z Tobą")
                .setContentText(muted ? "Głos wyciszony" : "Dotknij głowy, aby porozmawiać")
                .setOngoing(true)
                .setContentIntent(openPi)
                .addAction(0, muted ? "Włącz głos" : "Wycisz", mutePi)
                .addAction(0, "Zamknij", closePi)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void showBubble(String imagePath) {
        if (root == null) {
            root = new FrameLayout(this);
            ring = new GradientDrawable();
            ring.setShape(GradientDrawable.OVAL);
            ring.setColor(Color.parseColor("#14161B"));
            ring.setStroke(dp(3), Color.parseColor("#C8A96A"));
            root.setBackground(ring);
            int pad = dp(4);
            root.setPadding(pad, pad, pad, pad);
            root.setElevation(dp(8));
            face = new ImageView(this);
            face.setScaleType(ImageView.ScaleType.CENTER_CROP);
            root.addView(face, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

            int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
            lp = new WindowManager.LayoutParams(dp(sizeDp), dp(sizeDp), type,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.START;
            lp.x = getResources().getDisplayMetrics().widthPixels - dp(sizeDp) - dp(12);
            lp.y = dp(160);
            root.setOnTouchListener(new DragTouch());
            wm.addView(root, lp);
        } else {
            lp.width = lp.height = dp(mini ? 56 : sizeDp);
            wm.updateViewLayout(root, lp);
        }
        Bitmap bmp = imagePath != null ? BitmapFactory.decodeFile(imagePath) : null;
        if (bmp != null) {
            RoundedBitmapDrawable d = RoundedBitmapDrawableFactory.create(getResources(), bmp);
            d.setCircular(true);
            face.setImageDrawable(d);
        } else if (face.getDrawable() == null) {
            face.setImageDrawable(null);
            TextView t = new TextView(this);
            t.setText("A");
            t.setTextColor(Color.parseColor("#C8A96A"));
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
            t.setGravity(Gravity.CENTER);
            root.addView(t, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        }
    }

    private void toggleMini() {
        if (root == null) return;
        mini = !mini;
        lp.width = lp.height = dp(mini ? 56 : sizeDp);
        wm.updateViewLayout(root, lp);
    }

    private void openApp() {
        Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (i == null) i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        i.putExtra("alter_action", "talk");
        startActivity(i);
        FloatingHumanPlugin.emit("bubbleTap", null);
    }

    static void applyState(String s) {
        new Handler(Looper.getMainLooper()).post(() -> {
            if (self != null) self.setStateInternal(s);
        });
    }

    private void setStateInternal(String s) {
        state = s;
        if (root == null) return;
        int color = "listening".equals(s) ? Color.parseColor("#DC4646") : Color.parseColor("#C8A96A");
        ring.setStroke(dp("idle".equals(s) ? 3 : 5), color);
        if ("speaking".equals(s) || "listening".equals(s)) {
            if (pulse == null) {
                pulse = ValueAnimator.ofFloat(1f, 1.07f);
                pulse.setDuration("speaking".equals(s) ? 260 : 700);
                pulse.setRepeatMode(ValueAnimator.REVERSE);
                pulse.setRepeatCount(ValueAnimator.INFINITE);
                pulse.addUpdateListener(a -> {
                    float v = (float) a.getAnimatedValue();
                    root.setScaleX(v);
                    root.setScaleY(v);
                });
                pulse.start();
            }
        } else if (pulse != null) {
            pulse.cancel();
            pulse = null;
            root.setScaleX(1f);
            root.setScaleY(1f);
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        if (pulse != null) pulse.cancel();
        if (root != null) {
            try { wm.removeView(root); } catch (Exception ignored) { }
            root = null;
        }
        self = null;
        super.onDestroy();
    }

    /** Przeciąganie, dotknięcie i przytrzymanie pływającej głowy. */
    private class DragTouch implements View.OnTouchListener {
        private int startX, startY;
        private float downRawX, downRawY;
        private long downAt;
        private boolean moved;
        private final Handler h = new Handler(Looper.getMainLooper());
        private final Runnable longPress = () -> {
            if (!moved) { moved = true; toggleMini(); }
        };

        @Override
        public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startX = lp.x; startY = lp.y;
                    downRawX = e.getRawX(); downRawY = e.getRawY();
                    downAt = System.currentTimeMillis();
                    moved = false;
                    h.postDelayed(longPress, 650);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = e.getRawX() - downRawX, dy = e.getRawY() - downRawY;
                    if (Math.abs(dx) > dp(8) || Math.abs(dy) > dp(8)) {
                        moved = true;
                        h.removeCallbacks(longPress);
                    }
                    if (moved) {
                        lp.x = startX + (int) dx;
                        lp.y = startY + (int) dy;
                        wm.updateViewLayout(root, lp);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    h.removeCallbacks(longPress);
                    if (!moved && System.currentTimeMillis() - downAt < 600) openApp();
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    h.removeCallbacks(longPress);
                    return true;
                default:
                    return false;
            }
        }
    }
}
