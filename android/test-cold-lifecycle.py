#!/usr/bin/env python3
"""Host lifecycle guard test (JVM API doubles, not native ANR proof)."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,sys
base=Path(__file__).resolve().parent
source=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else (base/'src/io/neonguandan/game/MainActivity.java').read_text()
start=source.index('private void dispatchLifecycle(boolean active, ValueCallback<String> callback)')
i=source.index('{',start);j=i+1;depth=1
while depth:
 if source[j]=='{':depth+=1
 if source[j]=='}':depth-=1
 j+=1
method=source[start:j]
assert 'requestFirstVisualFrame(view);' in source
assert 'if (!visualFrameReady || !webReady || !resumed || !hasWindowFocus()' in source
assert 'if (focused && webReady && web != null)' in source
harness=r'''
public class ColdLifecycleTest {
 static class SystemClock {static long elapsedRealtime(){return 0;}}
 void startupTrace(String phase,long startMs){}
 interface ValueCallback<T>{void onReceiveValue(T v);}
 static class WebView {
  int calls; String last;
  void evaluateJavascript(String js,ValueCallback<String> c){calls++;last=js;if(c!=null)c.onReceiveValue("ok");}
 }
 WebView web=new WebView();
 boolean webReady;
 METHOD
 public static void main(String[] a){
  ColdLifecycleTest h=new ColdLifecycleTest();int[] callbacks={0};
  h.dispatchLifecycle(true,null);h.dispatchLifecycle(false,v->callbacks[0]++);
  if(h.web.calls!=0||callbacks[0]!=1)throw new AssertionError("pre-ready renderer IPC or dropped pause callback");
  h.webReady=true;h.dispatchLifecycle(true,v->callbacks[0]++);
  if(h.web.calls!=1||callbacks[0]!=2||!h.web.last.contains("guandan-resume"))throw new AssertionError("ready lifecycle not emitted");
  h.web=null;h.dispatchLifecycle(false,null);
  System.out.println("PASS: pre-ready focus/pause, ready reconcile, destroyed-web lifecycle guards");
 }
}
'''.replace('METHOD',method)
with TemporaryDirectory() as t:
 p=Path(t)/'ColdLifecycleTest.java';p.write_text(harness)
 subprocess.run(['java','com.sun.tools.javac.Main','-d',t,str(p)],check=True)
 subprocess.run(['java','-cp',t,'ColdLifecycleTest'],check=True)

def extract(sig):
 start=source.index(sig);i=source.index('{',start);j=i+1;depth=1
 while depth:
  if source[j]=='{':depth+=1
  if source[j]=='}':depth-=1
  j+=1
 return source[start:j]
visual_methods='\n'.join(extract(sig) for sig in [
 'private void clearVisualFrameWait()', 'private void resetVisualFrame()',
 'private boolean isCurrentVisualFrame(', 'private void onVisualFrameCommitted(',
 'private void requestFirstVisualFrame(', 'private void makeImmersive()'])
visual_harness=r'''
import java.util.ArrayDeque;
public class FirstVisualFrameTest {
 static class Build { static class VERSION {static int SDK_INT=35;} }
 static class SystemClock {static long elapsedRealtime(){return 1;}}
 static class View {
  static final int SYSTEM_UI_FLAG_IMMERSIVE_STICKY=1,SYSTEM_UI_FLAG_FULLSCREEN=2,SYSTEM_UI_FLAG_HIDE_NAVIGATION=4,SYSTEM_UI_FLAG_LAYOUT_STABLE=8,SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN=16,SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION=32;
  int flags,calls;void setSystemUiVisibility(int f){flags=f;calls++;}
 }
 static class Window {View decor=new View();View getDecorView(){return decor;}}
 static class Dialog {boolean showing;boolean isShowing(){return showing;}}
 static class ViewTreeObserver {
  interface OnDrawListener {void onDraw();}
  boolean alive=true;Runnable commit;OnDrawListener draw;
  boolean isAlive(){return alive;}
  void registerFrameCommitCallback(Runnable r){if(commit!=null)throw new AssertionError("duplicate commit");commit=r;}
  boolean unregisterFrameCommitCallback(Runnable r){if(r==commit)commit=null;return true;}
  void addOnDrawListener(OnDrawListener r){if(draw!=null)throw new AssertionError("duplicate draw");draw=r;}
  void removeOnDrawListener(OnDrawListener r){if(draw==r)draw=null;}
  void fireCommit(){Runnable r=commit;commit=null;r.run();}
 }
 static class WebView {
  abstract static class VisualStateCallback {public abstract void onComplete(long id);}
  final ViewTreeObserver observer=new ViewTreeObserver();final ArrayDeque<Runnable> queue=new ArrayDeque<>();
  int requests,invalidations;long id;VisualStateCallback visual;
  void postVisualStateCallback(long i,VisualStateCallback v){id=i;visual=v;requests++;}
  ViewTreeObserver getViewTreeObserver(){return observer;}
  boolean isHardwareAccelerated(){return true;}
  void post(Runnable run){queue.add(run);}
  void invalidate(){invalidations++;}
  void drain(){while(!queue.isEmpty())queue.remove().run();}
 }
 Window window=new Window();Window getWindow(){return window;}
 boolean resumed=true,focused=true,webReady=true,finishing,destroyed;
 boolean hasWindowFocus(){return focused;}boolean isFinishing(){return finishing;}boolean isDestroyed(){return destroyed;}
 Dialog exitDialog;WebView web=new WebView();
 boolean visualFrameRequested,visualFrameReady;
 int visualFrameGeneration;ViewTreeObserver visualFrameObserver;
 Runnable visualCommitCallback;ViewTreeObserver.OnDrawListener visualDrawListener;
 void startupTrace(String phase,long start){}
 METHODS
 void need(boolean yes,String message){if(!yes)throw new AssertionError(message);}
 public static void main(String[] args){
  FirstVisualFrameTest h=new FirstVisualFrameTest();
  h.makeImmersive();h.requestFirstVisualFrame(h.web);h.requestFirstVisualFrame(h.web);
  h.need(h.web.requests==1&&h.window.decor.calls==0,"PageFinished prematurely entered immersive/duplicated request");
  h.web.visual.onComplete(h.web.id+1);h.need(h.web.observer.commit==null,"Wrong visual request accepted");
  h.web.visual.onComplete(h.web.id);
  h.need(h.web.observer.commit!=null&&h.web.invalidations==1,"DOM callback failed to request committed draw");
  h.makeImmersive();h.need(h.window.decor.calls==0,"DOM-ready was mistaken for render submission");
  h.web.observer.fireCommit();
  h.need(h.window.decor.calls==0,"Frame commit not marshalled through UI turn");
  h.web.drain();
  h.need(h.visualFrameReady&&h.window.decor.calls==1&&h.visualFrameObserver==null,"Committed current frame did not enable immersive exactly once");
  // A paused or unfocused window must not steal focus, even after commit.
  h=new FirstVisualFrameTest();h.resumed=false;h.requestFirstVisualFrame(h.web);h.web.visual.onComplete(h.web.id);h.web.observer.fireCommit();h.web.drain();
  h.need(h.visualFrameReady&&h.window.decor.calls==0,"Paused frame entered immersive");
  h.resumed=true;h.focused=false;h.makeImmersive();h.need(h.window.decor.calls==0,"Unfocused window entered immersive");
  h.focused=true;h.exitDialog=new Dialog();h.exitDialog.showing=true;h.makeImmersive();h.need(h.window.decor.calls==0,"Dialog lost focus");
  h.exitDialog.showing=false;h.makeImmersive();h.need(h.window.decor.calls==1,"Resumed focused committed window failed");
  // Renderer loss cancels pending draw and stale callback cannot affect replacement.
  h=new FirstVisualFrameTest();WebView old=h.web;h.requestFirstVisualFrame(old);old.visual.onComplete(old.id);Runnable stale=old.observer.commit;
  h.resetVisualFrame();h.need(old.observer.commit==null,"Renderer loss failed to unregister pending commit");
  h.web=new WebView();h.requestFirstVisualFrame(h.web);stale.run();old.drain();old.visual.onComplete(old.id);
  h.need(!h.visualFrameReady&&h.window.decor.calls==0&&h.web.requests==1,"Stale renderer changed replacement visual state");
  h.web.visual.onComplete(h.web.id);h.web.observer.fireCommit();h.web.drain();h.need(h.window.decor.calls==1,"Replacement renderer never became immersive");
  // API26-28 path waits for draw then posted UI turn; no removal during onDraw.
  Build.VERSION.SDK_INT=28;h=new FirstVisualFrameTest();h.requestFirstVisualFrame(h.web);h.web.visual.onComplete(h.web.id);h.need(h.web.observer.draw!=null&&h.web.observer.commit==null,"Legacy path did not register DrawListener");
  h.web.observer.draw.onDraw();h.need(h.web.observer.draw!=null&&h.window.decor.calls==0,"Legacy onDraw removed listener or entered immersive synchronously");
  h.web.observer.draw.onDraw();h.web.drain();h.need(h.web.observer.draw==null&&h.window.decor.calls==1,"Legacy completed draw did not clean up and resume immersive");
  h=new FirstVisualFrameTest();h.requestFirstVisualFrame(h.web);h.web.observer.alive=false;h.web.visual.onComplete(h.web.id);
  h.need(!h.visualFrameRequested&&!h.visualFrameReady&&h.window.decor.calls==0,"Detached observer accepted");
  System.out.println("PASS: committed frame, focus/pause/dialog, stale renderer, legacy draw and detached observer JVM guards");
 }
}
'''.replace(' METHODS',visual_methods)
with TemporaryDirectory() as t:
 p=Path(t)/'FirstVisualFrameTest.java';p.write_text(visual_harness)
 subprocess.run(['java','com.sun.tools.javac.Main','-d',t,str(p)],check=True)
 subprocess.run(['java','-cp',t,'FirstVisualFrameTest'],check=True)
