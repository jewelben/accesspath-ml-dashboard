'use strict';

window.accesspathApi = (() => {
 const config = window.accesspathPagesConfig;
 let token;
 const callback = location.origin+location.pathname;
 const loginKey = 'accesspath-oidc';
 const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
 function apiURL(path){
  if(!/^\/api\/(?:me|metrics|study\/|hardware|jobs(?:\/|$))/.test(path))throw Error('Invalid API path');
  return config.apiOrigin+path.replace(/^\/api/,'/api/v1');
 }
 async function signIn(){
  const verifier=random(), state=random();
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  sessionStorage.setItem(loginKey,JSON.stringify({verifier,state,hash:location.hash,created:Date.now()}));
  const url=new URL(config.authorizationEndpoint);
  const query={client_id:config.clientId,redirect_uri:callback,response_type:'code',scope:config.scope,
               state,code_challenge:encode(new Uint8Array(hash)),code_challenge_method:'S256'};
  if(config.resource)query.resource=config.resource;
  for(const [key,value] of Object.entries(query))url.searchParams.set(key,value);
  location.assign(url);
 }
 async function finishSignIn(){
  const query=new URLSearchParams(location.search);
  if(!query.has('code')&&!query.has('error'))return false;
  const pending=JSON.parse(sessionStorage.getItem(loginKey)||'null');
  sessionStorage.removeItem(loginKey);
  const hash=pending?.hash||'';
  history.replaceState(null,'',callback+hash);
  if(query.has('error')||!pending||query.get('state')!==pending.state||Date.now()-pending.created>900000){
   throw Error('AccessPath could not complete sign-in. Try signing in again.');
  }
  const body=new URLSearchParams({grant_type:'authorization_code',client_id:config.clientId,code:query.get('code'),
                                  redirect_uri:callback,code_verifier:pending.verifier});
  if(config.resource)body.set('resource',config.resource);
  const response=await fetch(config.tokenEndpoint,{method:'POST',body,credentials:'omit',cache:'no-store',redirect:'error'});
  const result=await response.json();
  if(!response.ok||result.token_type?.toLowerCase()!=='bearer'||!result.access_token){
   throw Error('AccessPath could not complete sign-in. Try signing in again.');
  }
  token=result.access_token;
  return true;
 }
 const authorization = () => 'Bearer '+token;
 async function request(path,options={}){
  if(!token)throw Error('Sign in to AccessPath.');
  const headers=new Headers(options.headers);
  headers.set('Authorization',authorization());
  const response=await fetch(apiURL(path),{...options,headers,credentials:'omit',cache:'no-store',redirect:'error'});
  if(response.status===401){token=null;location.reload();}
  return response;
 }
 async function json(path,options){
  const response=await request(path,options);
  if(!response.ok){
   const result=await response.json().catch(()=>null);
   throw Error(result?.error||'The study API could not complete this request.');
  }
  return response.json();
 }
 async function image(path){
  const response=await request(path);
  if(!response.ok)throw Error('The slide image is unavailable.');
  return response.blob();
 }
 return {configured:Boolean(config.apiOrigin), signIn, finishSignIn, request, json, image, apiURL, authorization};
})();
