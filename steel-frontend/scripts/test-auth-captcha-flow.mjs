// Real React/StrictMode with isolated API and SDK fixtures; no real mail or account operations.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';

const require = process.env.AUTH_TEST_NODE_MODULES
  ? createRequire(join(process.env.AUTH_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
    import LoginPage from './src/LoginPage'; import GeetestWidget from './src/components/GeetestWidget';
    import {AuthProvider} from './src/context/AuthContext';
    import {AppSettingsProvider} from './src/context/AppSettingsContext';
    function Harness() {
      const [view,setView] = useState('login'), [reset,setReset] = useState(0), [proof,setProof] = useState('');
      window.fixture = {widget:()=>setView('widget'), hide:()=>setView('hidden'), reset:()=>setReset(n=>n+1)};
      return <>{view==='login' ? <LoginPage onLogin={user=>{window.loggedIn=user;}}/> : view==='widget' ?
        <GeetestWidget apiBase='/api/auth' resetSignal={reset} onToken={setProof} onClose={()=>setView('hidden')} onError={message=>{window.widgetError=message;}}/> : null}
        <output data-testid='proof'>{proof}</output></>;
    }
    createRoot(document.getElementById('root')).render(<React.StrictMode><AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider></React.StrictMode>);
  ` },
  bundle: true, write: false, format: 'esm', jsx: 'automatic',
  define: {'process.env.NODE_ENV': '"development"', 'import.meta.env.VITE_API_BASE_URL': '""'},
});
function hold() {
  let release, arrived;
  return {promise:new Promise(resolve=>{release=resolve;}), arrived:new Promise(resolve=>{arrived=resolve;}), release:()=>release(), started:()=>arrived()};
}
const errors = [];
const browser = await chromium.launch({headless:true});
async function openClient(emailVerification = true, { delayConfig = false, loadSdk = false, provider = 'geetest', context = null, page: existingPage = null, url = 'http://auth.test/' } = {}) {
  const page = existingPage || (context ? await context.newPage() : await browser.newPage());
  const resetEmail = new URL(url).searchParams.get('email');
  page.setDefaultTimeout(10000);
  page.on('pageerror', error=>errors.push(error.message));
  const api = {registers:0, validates:0, sends:0, logins:0, resets:0, resetPasswords:0, sdkLoads:0, registrations:[], failLogin:false, failValidation:false, failReset:false, holdValidation:null, holdSend:null, codeEmail:'', proofs:new Set(provider==='turnstile'?['turnstile-1','turnstile-2']:[])};
  const configGate = delayConfig ? hold() : null;
  await page.addInitScript(({ loadSdk }) => {
    localStorage.setItem('steel_agent_legal_agreed','1');
    window.resetMessages=[];
    const postMessage=BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage=function(message){window.resetMessages.push(message);return postMessage.call(this,message);};
    window.captchas=[]; window.pendingSdk=[]; window.holdSdk=false;
    window.turnstiles=[];
    window.turnstile = {
      render(container,options) {
        const id=`turnstile-${window.turnstiles.length+1}`, button=document.createElement('button');
        button.textContent='fixture turnstile verify';button.onclick=()=>options.callback(id);container.appendChild(button);
        window.turnstiles.push({id,options,button});return id;
      },
      reset(){},remove(id){window.turnstiles.find(widget=>widget.id===id).button.remove();},
    };
    window.installFixtureSdk = () => { window.initGeetest = (config, callback) => {
      const handlers={}, popup=document.createElement('div');popup.className='fixture-popup';
      const captcha = {
        destroyed:false, handlers,
        onReady(fn){handlers.ready=fn;queueMicrotask(fn);return this;}, onSuccess(fn){handlers.success=fn;return this;},
        onError(fn){handlers.error=fn;return this;},
        onClose(fn){handlers.close=fn;return this;},
        getValidate(){return window.emptyValidate ? null : {geetest_challenge:config.challenge,geetest_validate:'fixture',geetest_seccode:'fixture'};},
        verify(){const button=document.createElement('button');button.textContent='fixture verify';
          button.onclick=()=>{void handlers.success();handlers.close();};
          const close=document.createElement('button');close.textContent='fixture cancel';close.onclick=()=>handlers.close();
          popup.append(button,close);document.body.appendChild(popup);},
        destroy(){this.destroyed=true;popup.remove();},
      };
      window.captchas.push(captcha);
      if(window.holdSdk)window.pendingSdk.push(()=>callback(captcha));else callback(captcha);
    }; };
    if (!loadSdk) window.installFixtureSdk();
  }, { loadSdk });
  await page.route('**/*', async route => {
    const url=new URL(route.request().url());
    if(url.href==='https://static.geetest.com/static/tools/gt.js') {
      api.sdkLoads++;
      return api.sdkLoads===1 ? route.abort('failed') : route.fulfill({contentType:'text/javascript',body:'window.installFixtureSdk();'});
    }
    if(url.origin!=='http://auth.test')return route.abort();
    const path=url.pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(!path.startsWith('/api/'))return route.fulfill({status:404,body:''});
    if(path==='/api/auth/me')return route.fulfill({json:{authenticated:false}});
    if(path==='/api/auth/captcha-config') {
      if(configGate){configGate.started();await configGate.promise;}
      return route.fulfill({json:{provider,geetest_captcha_id:'fixture',turnstile_site_key:'fixture'}});
    }
    if(path==='/api/auth/security-config')return route.fulfill({json:{registration_enabled:true,email_verify_enabled:emailVerification,password_reset_enabled:true}});
    if(path==='/api/auth/geetest/register') {
      api.registers++;return route.fulfill({json:{success:true,data:{gt:'fixture',challenge:`proof-${api.registers}`,success:1,new_captcha:true}}});
    }
    const body=route.request().postDataJSON();
    if(path==='/api/auth/geetest/validate') {
      api.validates++;
      if(api.holdValidation){const gate=api.holdValidation;api.holdValidation=null;gate.started();await gate.promise;}
      if(api.failValidation){api.failValidation=false;return route.fulfill({json:{success:false,message:'fixture unavailable'}});}
      api.proofs.add(body.challenge);return route.fulfill({json:{success:true}});
    }
    if(path==='/api/auth/send-code') {
      api.sends++;assert.ok(api.proofs.delete(body.geetest_token),'sending requires a new human proof');
      if(api.holdSend){const gate=api.holdSend;api.holdSend=null;gate.started();await gate.promise;}
      api.codeEmail=body.email;return route.fulfill({json:{success:true,message:'验证码已发送'}});
    }
    if(path==='/api/auth/register') {
      api.registrations.push(body);
      if(emailVerification ? body.code!=='246810'||body.email!==api.codeEmail : !api.proofs.delete(body.geetest_token))
        return route.fulfill({status:400,json:{detail:'邮箱验证码错误或已过期'}});
      return route.fulfill({json:{authenticated:true,username:body.username,email:body.email,role:'researcher'}});
    }
    if(path==='/api/auth/login') {
      api.logins++;assert.ok(api.proofs.delete(body.geetest_token||body.turnstile_token));
      return api.failLogin ? route.fulfill({status:401,json:{detail:'邮箱或密码不正确'}})
        : route.fulfill({json:{authenticated:true,username:'fixture-user',email:body.email}});
    }
    if(path==='/api/auth/forgot-password') {
      api.resets++;assert.ok(api.proofs.delete(body.geetest_token));
      return route.fulfill({json:{success:true,message:'密码重置链接已发送'}});
    }
    if(path==='/api/auth/reset-password') {
      api.resetPasswords++;assert.equal(body.token,'fixture-reset-token');
      assert.equal(body.email,resetEmail);assert.ok(body.password.length>=6);
      return api.failReset ? route.fulfill({status:400,json:{detail:'重置链接已失效'}})
        : route.fulfill({json:{success:true,message:'密码已重置'}});
    }
    throw new Error(`Unexpected fixture request: ${path}`);
  });
  await Promise.all([page.waitForResponse(response=>response.url().endsWith('/security-config')),page.goto(url)]);
  if(!delayConfig)await page.waitForFunction(name=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent===name);return button&&!button.disabled;},new URL(url).searchParams.has('token')?'重置密码':'登录');
  return {page,api,configGate};
}
async function settle(page) {
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function verify(page) {
  await Promise.all([page.waitForResponse(response=>response.url().endsWith('/geetest/validate')),
    page.getByRole('button',{name:'fixture verify',exact:true}).click()]);
  await settle(page);
}
async function prepareRegistration(page, withCode=true) {
  await page.getByRole('button',{name:'立即注册',exact:true}).click();
  await page.getByPlaceholder('3-32 个字符').fill('fixture-user');
  await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
  await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
  await page.getByPlaceholder('再次输入密码').fill('fixture-password');
  if(withCode) await page.getByPlaceholder('6 位验证码').fill('246810');
}
const resetUrl=email=>`http://auth.test/?reset_password=1&email=${encodeURIComponent(email)}&token=fixture-reset-token`;
async function requestResetLink(page) {
  await page.getByRole('button',{name:'忘记密码？',exact:true}).click();
  await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
  await page.getByRole('button',{name:'发送密码重置链接',exact:true}).click();await verify(page);
  await page.getByText('密码重置链接已发送',{exact:true}).waitFor();
}
async function submitPasswordReset(page) {
  await page.getByPlaceholder('至少 6 位密码').fill('fixture-new-password');
  await page.getByPlaceholder('再次输入密码').fill('fixture-new-password');
  await page.getByRole('button',{name:'重置密码',exact:true}).click();
}
try {
  {
    const {page,api}=await openClient();
    assert.equal(api.registers,0,'visiting the form must not create a challenge');
    await prepareRegistration(page);
    await page.getByRole('button',{name:'验证码',exact:true}).click();
    await verify(page);
    await page.getByText('验证码已发送',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'fixture verify',exact:true}).count(),0);
    const registers=api.registers;
    await page.getByPlaceholder('6 位验证码').fill('000000');
    await page.getByRole('button',{name:'注册',exact:true}).click();
    await page.getByText('邮箱验证码错误或已过期',{exact:true}).waitFor();
    assert.equal(api.registers,registers,'a wrong email code must not reset the slider');
    await page.getByPlaceholder('6 位验证码').fill('246810');
    await page.getByRole('button',{name:'注册',exact:true}).click();
    await page.waitForFunction(()=>Boolean(window.loggedIn));
    assert.equal(api.validates,1);assert.equal(api.sends,1);assert.equal(api.registers,registers);
    assert.equal(api.registrations[1].geetest_token,undefined);
    assert.equal(await page.evaluate(()=>window.captchas.filter(c=>!c.destroyed).length),0);
    await page.close();
  }
  {
    const {page,api}=await openClient();await prepareRegistration(page);
    await page.getByRole('button',{name:'验证码',exact:true}).evaluate(button=>{button.click();button.click();});
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();assert.equal(api.registers,1);
    api.holdSend=hold();const gate=api.holdSend;
    await page.getByRole('button',{name:'fixture verify',exact:true}).click();
    await gate.arrived;
    await page.getByRole('button',{name:'立即登录',exact:true}).click();
    assert.equal(await page.getByPlaceholder('3-32 个字符').count(),1,'pending requests must not cross modes');
    gate.release();await page.getByText('验证码已发送',{exact:true}).waitFor();assert.equal(api.sends,1);
    await page.getByRole('button',{name:'验证码',exact:true}).click();
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();assert.equal(api.sends,1);
    await verify(page);
    await page.getByText('验证码已发送',{exact:true}).waitFor();assert.equal(api.sends,2);
    await page.getByPlaceholder('请输入邮箱地址').fill('other@example.com');
    assert.equal(await page.getByRole('button',{name:'fixture verify',exact:true}).count(),0);
    assert.equal(await page.getByPlaceholder('6 位验证码').inputValue(),'');await page.close();
  }
  for(const failed of [false,true]) {
    const {page,api}=await openClient();api.failLogin=failed;
    await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
    await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
    assert.equal(api.registers,0,'typing must not initialize the SDK');
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await verify(page);
    if(failed) {
      await page.getByText('邮箱或密码不正确',{exact:true}).waitFor();
      assert.equal(api.registers,1,'failure must wait for the next explicit submission');
      await page.getByRole('button',{name:'登录',exact:true}).click();
      await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
      assert.equal(api.registers,2);
      await page.evaluate(()=>{void window.captchas[0].handlers.success();window.captchas[0].handlers.error();window.captchas[0].handlers.ready();});
      await settle(page);assert.equal(api.validates,1);assert.equal(api.registers,2);
    } else {
      await page.waitForFunction(()=>Boolean(window.loggedIn));await settle(page);assert.equal(api.registers,1);
    }
    assert.equal(await page.evaluate(()=>window.captchas.filter(c=>!c.destroyed).length),failed?1:0);
    assert.equal(await page.locator('.fixture-popup').count(),failed?1:0);await page.close();
  }
  {
    const {page,api}=await openClient(false);await prepareRegistration(page,false);
    await page.getByRole('button',{name:'注册',exact:true}).click();await verify(page);await page.waitForFunction(()=>Boolean(window.loggedIn));
    assert.equal(api.registrations[0].geetest_token,'proof-1');assert.equal(api.registers,1);await page.close();
  }
  {
    const {page,api}=await openClient();await page.evaluate(()=>window.fixture.widget());
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();api.holdValidation=hold();const gate=api.holdValidation;
    await page.evaluate(()=>{const c=window.captchas.at(-1);void c.handlers.success();void c.handlers.success();});
    await gate.arrived;assert.equal(api.validates,1);
    await page.evaluate(()=>window.fixture.reset());await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
    gate.release();await settle(page);
    assert.equal(await page.getByTestId('proof').textContent(),'','an old validation cannot restore the proof');
    assert.equal(await page.evaluate(()=>window.captchas.filter(c=>!c.destroyed).length),1);await page.close();
  }
  {
    const {page,api}=await openClient();api.failValidation=true;await page.evaluate(()=>window.fixture.widget());await verify(page);
    await page.getByRole('button',{name:/点击重试/}).waitFor();assert.equal(await page.locator('.fixture-popup').count(),0);
    await page.getByRole('button',{name:/点击重试/}).click();await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
    assert.equal(await page.locator('.fixture-popup').count(),1);await page.close();
  }
  {
    const {page,api}=await openClient();
    await page.getByRole('button',{name:'登录',exact:true}).click();
    assert.equal(api.registers,0,'invalid forms must not open a challenge');
    await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
    await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'fixture cancel',exact:true}).click();await settle(page);
    assert.equal(api.logins,0);assert.equal(api.validates,0);assert.equal(await page.locator('.fixture-popup').count(),0);
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
    await page.getByPlaceholder('请输入邮箱地址').fill('changed@example.com');await settle(page);
    assert.equal(await page.locator('.fixture-popup').count(),0,'form changes must cancel the old action');
    await page.evaluate(()=>{void window.captchas.at(-1).handlers.success();});await settle(page);
    assert.equal(api.logins,0);assert.equal(api.validates,0);
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
    await page.getByRole('checkbox').last().uncheck();await settle(page);
    assert.equal(await page.locator('.fixture-popup').count(),0,'withdrawing consent must cancel the pending submission');
    await page.evaluate(()=>{void window.captchas.at(-1).handlers.success();});await settle(page);
    assert.equal(api.logins,0);await page.close();
  }
  {
    const {page}=await openClient();await page.evaluate(()=>{window.holdSdk=true;window.fixture.widget();});
    await page.waitForFunction(()=>window.pendingSdk.length===1);await page.evaluate(()=>window.fixture.hide());await settle(page);
    await page.evaluate(()=>window.pendingSdk.shift()());await settle(page);
    assert.equal(await page.locator('.fixture-popup').count(),0,'late SDK instances must be destroyed');await page.close();
  }
  {
    const {page,api}=await openClient();
    await page.getByRole('button',{name:'忘记密码？',exact:true}).click();
    await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
    assert.equal(api.registers,0);
    await page.getByRole('button',{name:'发送密码重置链接',exact:true}).click();await verify(page);
    await page.getByText('密码重置链接已发送',{exact:true}).waitFor();
    assert.equal(api.resets,1);assert.equal(api.registers,1);
    assert.equal(await page.locator('.fixture-popup').count(),0);await page.close();
  }
  {
    const {page,api,configGate}=await openClient(true,{delayConfig:true});await configGate.arrived;
    await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
    await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
    assert.equal(await page.getByRole('button',{name:'登录',exact:true}).isDisabled(),true);
    await page.getByPlaceholder('至少 6 位密码').press('Enter');await settle(page);
    assert.equal(api.logins,0);assert.equal(api.registers,0);
    configGate.release();await page.waitForFunction(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent==='登录');return button&&!button.disabled;});
    await page.getByRole('button',{name:'登录',exact:true}).click();await verify(page);
    await page.waitForFunction(()=>Boolean(window.loggedIn));assert.equal(api.logins,1);await page.close();
  }
  {
    const {page,api}=await openClient(true,{loadSdk:true});await page.evaluate(()=>window.fixture.widget());
    await page.getByRole('button',{name:/极验脚本加载失败.*点击重试/}).waitFor();
    assert.equal(await page.locator('script[src="https://static.geetest.com/static/tools/gt.js"]').count(),0);
    await page.getByRole('button',{name:/点击重试/}).click();
    await page.getByRole('button',{name:'fixture verify',exact:true}).waitFor();
    assert.equal(api.sdkLoads,2);await verify(page);
    assert.equal(await page.getByTestId('proof').textContent(),'proof-1');await page.close();
  }
  {
    const {page,api}=await openClient();await page.evaluate(()=>{window.emptyValidate=true;window.fixture.widget();});
    await page.getByRole('button',{name:'fixture verify',exact:true}).click();
    await page.getByRole('button',{name:/极验未返回有效凭证.*点击重试/}).waitFor();
    assert.equal(api.validates,0);assert.equal(await page.locator('.fixture-popup').count(),0);await page.close();
  }
  {
    const {page,api}=await openClient(true,{provider:'turnstile'});
    await page.getByPlaceholder('请输入邮箱地址').fill('user@example.com');
    await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'fixture turnstile verify',exact:true}).waitFor();
    await page.getByPlaceholder('请输入邮箱地址').fill('other@example.com');await settle(page);
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'fixture turnstile verify',exact:true}).waitFor();
    await page.evaluate(()=>{const old=window.turnstiles[0];old.options.callback(old.id);old.options['error-callback']();});
    await settle(page);assert.equal(api.logins,0,'callbacks from removed widgets cannot submit a new action');
    await page.getByRole('button',{name:'fixture turnstile verify',exact:true}).click();
    await page.waitForFunction(()=>Boolean(window.loggedIn));assert.equal(api.logins,1);await page.close();
  }
  for (const provider of ['geetest','turnstile','slider']) {
    const {page,api}=await openClient(true,{provider});
    await page.getByPlaceholder('请输入邮箱地址').fill('not-an-email');
    await page.getByPlaceholder('至少 6 位密码').fill('fixture-password');
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByText('邮箱格式不正确',{exact:true}).waitFor();assert.equal(api.logins,0);
    await prepareRegistration(page);
    await page.getByPlaceholder('请输入邮箱地址').fill('invalid@domain');
    await page.getByRole('button',{name:'验证码',exact:true}).click();
    await page.getByText('邮箱格式不正确',{exact:true}).waitFor();assert.equal(api.sends,0);
    await page.getByPlaceholder('6 位验证码').fill('246810');
    await page.getByRole('button',{name:'注册',exact:true}).click();
    await page.getByText('邮箱格式不正确',{exact:true}).waitFor();assert.equal(api.registrations.length,0);
    await page.getByRole('button',{name:'立即登录',exact:true}).click();
    await page.getByRole('button',{name:'忘记密码？',exact:true}).click();
    await page.getByRole('button',{name:'发送密码重置链接',exact:true}).click();
    await page.getByText('邮箱格式不正确',{exact:true}).waitFor();assert.equal(api.resets,0);
    assert.equal(api.registers,0);assert.equal(await page.locator('.fixture-popup').count(),0);
    assert.equal(await page.getByRole('button',{name:'fixture turnstile verify',exact:true}).count(),0);
    assert.equal(await page.getByText('完成滑块验证',{exact:true}).count(),0);await page.close();
  }
  {
    const context=await browser.newContext();
    const original=await openClient(true,{context});await requestResetLink(original.page);
    const reset=await openClient(true,{context,url:resetUrl('user@example.com')});
    await reset.page.evaluate(()=>{window.closeAttempts=0;window.close=()=>{window.closeAttempts++;};});
    assert.equal(new URL(reset.page.url()).search,'','the email token must be removed from the address bar');
    await submitPasswordReset(reset.page);
    await original.page.getByText('密码已重置，请重新登录',{exact:true}).waitFor();
    await reset.page.getByText('密码已重置，请重新登录',{exact:true}).waitFor();
    await reset.page.waitForFunction(()=>window.closeAttempts===1);
    assert.equal(await original.page.getByRole('button',{name:'登录',exact:true}).count(),1);
    assert.equal(await original.page.getByPlaceholder('请输入邮箱地址').inputValue(),'user@example.com');
    assert.equal(await original.page.getByPlaceholder('至少 6 位密码').inputValue(),'');
    const messages=await reset.page.evaluate(()=>window.resetMessages);
    assert.equal(messages[0].type,'completed');assert.equal(messages[0].email,'user@example.com');
    assert.ok(!JSON.stringify(messages).includes('fixture-reset-token'));
    assert.ok(!JSON.stringify(messages).includes('fixture-new-password'));
    assert.equal(reset.api.resetPasswords,1);await context.close();
  }
  {
    const context=await browser.newContext();
    const original=await openClient(true,{context});await requestResetLink(original.page);
    const reset=await openClient(true,{context,url:resetUrl('user@example.com')});reset.api.failReset=true;
    await reset.page.evaluate(()=>{window.closeAttempts=0;window.close=()=>{window.closeAttempts++;};});
    await submitPasswordReset(reset.page);await reset.page.getByText('重置链接已失效',{exact:true}).waitFor();
    assert.equal(await original.page.getByRole('button',{name:'发送密码重置链接',exact:true}).count(),1);
    assert.equal(await reset.page.evaluate(()=>window.closeAttempts),0);
    assert.deepEqual(await reset.page.evaluate(()=>window.resetMessages),[]);
    reset.api.failReset=false;await submitPasswordReset(reset.page);
    await original.page.getByText('密码已重置，请重新登录',{exact:true}).waitFor();
    await reset.page.waitForFunction(()=>window.closeAttempts===1);await context.close();
  }
  for (const hasOtherEmail of [false,true]) {
    const context=await browser.newContext();
    const original=hasOtherEmail ? await openClient(true,{context}) : null;
    if(original)await requestResetLink(original.page);
    const reset=await openClient(true,{context,url:resetUrl(hasOtherEmail?'other@example.com':'user@example.com')});
    await reset.page.evaluate(()=>{window.closeAttempts=0;window.close=()=>{window.closeAttempts++;};});
    await submitPasswordReset(reset.page);await reset.page.getByText('密码已重置，请重新登录',{exact:true}).waitFor();
    await settle(reset.page);
    assert.equal(await reset.page.evaluate(()=>window.closeAttempts),0,'no matching original tab means the reset tab stays open');
    assert.equal(await reset.page.getByRole('button',{name:'登录',exact:true}).count(),1);
    if(original)assert.equal(await original.page.getByRole('button',{name:'发送密码重置链接',exact:true}).count(),1);
    await context.close();
  }
  {
    const context=await browser.newContext();
    const original=await openClient(true,{context});await requestResetLink(original.page);
    const popup=original.page.waitForEvent('popup');await original.page.evaluate(()=>window.open('about:blank'));
    const reset=await openClient(true,{page:await popup,url:resetUrl('user@example.com')});
    const closed=reset.page.waitForEvent('close');await submitPasswordReset(reset.page);await closed;
    await original.page.getByText('密码已重置，请重新登录',{exact:true}).waitFor();
    assert.equal(reset.api.resetPasswords,1);assert.equal(context.pages().length,1);await context.close();
  }
  assert.deepEqual(errors,[]);
  console.log('auth captcha flow: 22 browser scenarios passed');
} finally { await browser.close(); }
