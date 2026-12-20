package vn.mylittlecompany.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

@CapacitorPlugin(
    name = "VoiceInput",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class VoiceInputPlugin extends Plugin {
    private SpeechRecognizer activeRecognizer;

    @Override
    protected void handleOnDestroy() {
        destroyActiveRecognizer();
        super.handleOnDestroy();
    }

    private void destroyActiveRecognizer() {
        if (activeRecognizer != null) {
            try {
                activeRecognizer.cancel();
            } catch (Exception ignored) {
            }
            try {
                activeRecognizer.destroy();
            } catch (Exception ignored) {
            }
            activeRecognizer = null;
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        boolean available = SpeechRecognizer.isRecognitionAvailable(getContext());
        if (!available) {
            Intent test = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            available = test.resolveActivity(getContext().getPackageManager()) != null;
        }
        ret.put("available", available);
        call.resolve(ret);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermCallback");
            return;
        }
        launchRecognition(call);
    }

    @PermissionCallback
    private void microphonePermCallback(PluginCall call) {
        if (call == null) return;
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("PERMISSION_DENIED");
            return;
        }
        launchRecognition(call);
    }

    private void launchRecognition(PluginCall call) {
        String locale = call.getString("locale", "vi-VN");
        String prompt = call.getString("prompt", "");

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (prompt != null && !prompt.isEmpty()) {
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        }

        try {
            startActivityForResult(call, intent, "handleSpeechResult");
        } catch (ActivityNotFoundException ignored) {
            startDirectSpeechRecognizer(call, locale);
        } catch (Exception ex) {
            startDirectSpeechRecognizer(call, locale);
        }
    }

    private void startDirectSpeechRecognizer(PluginCall call, String locale) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("VOICE_UNAVAILABLE");
            return;
        }

        activity.runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("VOICE_UNAVAILABLE");
                return;
            }

            destroyActiveRecognizer();

            final boolean[] settled = { false };
            try {
                SpeechRecognizer recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                activeRecognizer = recognizer;

                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onPartialResults(Bundle partialResults) {}
                    @Override public void onEvent(int eventType, Bundle params) {}

                    @Override
                    public void onError(int error) {
                        if (settled[0]) return;
                        settled[0] = true;
                        destroyActiveRecognizer();
                        if (error == SpeechRecognizer.ERROR_NO_MATCH
                                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            JSObject ret = new JSObject();
                            ret.put("text", "");
                            call.resolve(ret);
                        } else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                            call.reject("PERMISSION_DENIED");
                        } else {
                            call.reject("VOICE_ERROR");
                        }
                    }

                    @Override
                    public void onResults(Bundle results) {
                        if (settled[0]) return;
                        settled[0] = true;
                        ArrayList<String> matches = results != null
                                ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                : null;
                        String best = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                        destroyActiveRecognizer();
                        JSObject ret = new JSObject();
                        ret.put("text", best != null ? best.trim() : "");
                        call.resolve(ret);
                    }
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                recognizer.startListening(intent);
            } catch (Exception ex) {
                if (!settled[0]) {
                    settled[0] = true;
                    destroyActiveRecognizer();
                    call.reject("VOICE_UNAVAILABLE", ex);
                }
            }
        });
    }

    @ActivityCallback
    private void handleSpeechResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            String best = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
            ret.put("text", best != null ? best.trim() : "");
            call.resolve(ret);
        } else {
            ret.put("text", "");
            call.resolve(ret);
        }
    }
}
