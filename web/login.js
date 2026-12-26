const el=id=>document.getElementById(id);
const messages={
  off:'Войди, чтобы автоматически получать тексты и таймкоды треков из Яндекс Музыки.',
  starting:'Запрашиваю одноразовый код у Яндекса…',
  pending:'Открой Яндекс ID, введи этот код и подтверди вход. «ЭХО» подключится автоматически.',
  expired:'Срок действия кода или сеанса истёк. Войди ещё раз.',
  denied:'Яндекс не подтвердил вход. Можно получить новый код.',
  error:'Не удалось связаться с Яндексом. Проверь интернет и попробуй снова.',
  restore_error:'Не удалось восстановить вход на этом компьютере. Подключи аккаунт заново.',
  remove_error:'В этом окне сеанс завершён. Не удалось удалить сохранённый вход с диска.',
};
export function bindLogin(send,changed,notice){
  let version=-1,previous='',remaining=-1;
  const action=async (button,cmd,options)=>{
    button.disabled=true;
    try{
      const answer=await send(cmd,options);
      if(!answer?.ok)notice('Не удалось связаться с «ЭХО». Перезапусти приложение.');
    }finally{button.disabled=false}
  };
  el('signIn').onclick=()=>action(el('signIn'),'login',{remember:el('remember').checked});
  el('cancelLogin').onclick=()=>action(el('cancelLogin'),'abortLogin');
  el('signOut').onclick=()=>action(el('signOut'),'logout');
  el('copyCode').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(el('deviceCode').textContent);
      el('copyCode').textContent='Готово';
    }catch{notice('Выдели код мышью и скопируй его вручную.')}
  };
  return login=>{
    if(!login)return;
    const state=login.state;
    const connected=state==='connected';
    const pending=state==='pending';
    const busy=pending||state==='starting';
    if(version!==login.version){
      if(version>=0){
        changed();
        notice(connected?'Яндекс Музыка подключена':state==='expired'?'Нужно войти в Яндекс Музыку заново':'Сеанс «ЭХО» завершён');
      }
      version=login.version;
    }
    if(pending&&remaining!==login.left){
      remaining=login.left;
      el('timeLeft').textContent='Осталось '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
    }
    if(state===previous)return;
    previous=state;
    el('account').classList.toggle('connected',connected);
    el('signOut').hidden=!connected;
    el('signInArea').hidden=connected||busy;
    el('confirmArea').hidden=!busy;
    el('pairing').hidden=!pending;
    el('copyCode').textContent='Скопировать';
    el('deviceCode').textContent=pending?login.code:'';
    el('openYa').removeAttribute('href');
    if(pending){
      const target=new URL(login.url);
      if(target.protocol==='https:'&&['ya.ru','yandex.ru','oauth.yandex.ru','passport.yandex.ru','yandex.com','oauth.yandex.com'].includes(target.host)){
        el('openYa').href=target.href;
      }
    }else{
      remaining=-1;
      el('timeLeft').textContent='';
    }
    let message=messages[state]||'';
    if(connected){
      message=login.saved?'Вход сохранён для этого пользователя Windows.':login.env?'Вход через переменную окружения. При следующем запуске она снова подключит аккаунт.':'Аккаунт подключён до закрытия «ЭХО».';
      if(login.storageError)message='Вход выполнен, но Windows не удалось сохранить его на диске.';
    }
    el('accountInfo').textContent=message;
  };
}
