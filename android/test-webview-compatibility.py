#!/usr/bin/env python3
"""Check runtime eligibility policy and native startup guard without a device."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
base=Path(__file__).resolve().parent
src=base/'src/io/neonguandan/game'
main=(src/'MainActivity.java').read_text()
assert 'WebView.getCurrentWebViewPackage()' in main,'Native startup must handle absent/old WebView provider'
creation=main.split('private void createGameWebView()',1)[1].split('private void initializeGameWebView()',1)[0]
assert creation.index('WebView.getCurrentWebViewPackage()')<creation.index('initializeGameWebView()')
assert 'WebViewCompatibility.supported(provider.versionName)' in creation
assert 'catch (RuntimeException' in creation and 'showNativeNotice(' in creation
assert 'clearCache(' not in main and 'deleteAllData(' not in main,'Fallback cannot erase existing game saves'
harness='''package io.neonguandan.game;
public class CompatibilityTest {
 public static void main(String[] a) {
  String[] yes={"108.0.5359.79","108","109.0.1.2","137.0.7151.100","144.0.0.0"};
  String[] no={null,""," ","60.0.3112.107","92.0.1.2","107.0.5304.141","broken","v108.0.0.0","108garbled","999999999999999999999","-1"};
  for(String s:yes)if(!WebViewCompatibility.supported(s))throw new AssertionError("unexpected rejection "+s);
  for(String s:no)if(WebViewCompatibility.supported(s))throw new AssertionError("unexpected acceptance "+s);
  System.out.println("PASS: "+(yes.length+no.length)+" WebView compatibility policy cases");
 }
}'''
with TemporaryDirectory(prefix='guandan-provider-policy-') as t:
 p=Path(t)/'CompatibilityTest.java';p.write_text(harness)
 subprocess.run(['java','com.sun.tools.javac.Main','-d',t,str(src/'WebViewCompatibility.java'),str(p)],check=True)
 subprocess.run(['java','-cp',t,'io.neonguandan.game.CompatibilityTest'],check=True)
print('NOTE: real provider version and fallback still need emulator verification.')
