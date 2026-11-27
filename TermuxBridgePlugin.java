package com.forja.agent;

// TermuxBridgePlugin — ponte entre o Forja e o Termux usando a API oficial
// de comandos externos do Termux (com.termux.permission.RUN_COMMAND).
//
// NÃO TESTADO EM COMPILAÇÃO REAL — este código segue a API documentada do
// Termux:RunCommandService, mas precisa ser validado num build real antes
// de confiar nele em produção. Se algo não bater (nome de extra, ação),
// confira a versão instalada do Termux, porque esses nomes já mudaram
// entre versões no passado.
//
// Passo a passo pra instalar isso no projeto (depois que `android/` existir):
//   1. Copie este arquivo para:
//      android/app/src/main/java/com/forja/agent/TermuxBridgePlugin.java
//   2. Em android/app/src/main/java/com/forja/agent/MainActivity.java,
//      dentro de onCreate, ANTES de super.onCreate, adicione:
//        registerPlugin(TermuxBridgePlugin.class);
//   3. Em android/app/src/main/AndroidManifest.xml, dentro de <manifest>,
//      adicione:
//        <uses-permission android:name="com.termux.permission.RUN_COMMAND" />
//   4. No Termux do celular, edite ~/.termux/termux.properties e garanta:
//        allow-external-apps = true
//      depois rode: termux-reload-settings
//   5. Na primeira execução, o Android vai pedir a permissão RUN_COMMAND —
//      aceite. Em alguns aparelhos é preciso conceder manualmente em
//      Ajustes > Apps > Forja > Permissões.

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.os.ResultReceiver;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TermuxBridge")
public class TermuxBridgePlugin extends Plugin {

    private static final String TERMUX_SERVICE =
        "com.termux.app.RunCommandService";
    private static final String TERMUX_PACKAGE = "com.termux";
    private static final String ACTION_RUN_COMMAND =
        "com.termux.RUN_COMMAND";

    @PluginMethod
    public void runCommand(PluginCall call) {
        String command = call.getString("command");
        String workdir = call.getString("workdir", "");
        boolean background = Boolean.TRUE.equals(call.getBoolean("background", false));

        if (command == null || command.isEmpty()) {
            call.reject("Parâmetro 'command' é obrigatório.");
            return;
        }

        try {
            Intent intent = new Intent();
            intent.setClassName(TERMUX_PACKAGE, TERMUX_SERVICE);
            intent.setAction(ACTION_RUN_COMMAND);
            intent.putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash");
            intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-c", command });
            if (workdir != null && !workdir.isEmpty()) {
                intent.putExtra("com.termux.RUN_COMMAND_WORKDIR", workdir);
            }
            intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", background);
            intent.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0");

            // Recebe o resultado via ResultReceiver (suportado em versões
            // recentes do Termux:API / RunCommandService).
            ResultReceiver receiver = new ResultReceiver(null) {
                @Override
                protected void onReceiveResult(int resultCode, Bundle resultData) {
                    JSObject ret = new JSObject();
                    ret.put("stdout", resultData.getString("stdout", ""));
                    ret.put("stderr", resultData.getString("stderr", ""));
                    ret.put("exitCode", resultData.getInt("exitCode", resultCode));
                    call.resolve(ret);
                }
            };
            intent.putExtra("com.termux.RUN_COMMAND_RESULT_BUNDLE_RECEIVER", receiver);

            getContext().startService(intent);
        } catch (Exception e) {
            call.reject("Erro ao acionar o Termux: " + e.getMessage(), e);
        }
    }
}
