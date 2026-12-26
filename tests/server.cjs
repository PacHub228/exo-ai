// Serve a synthetic track without using the Windows media session or saved credentials.
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const path=require('node:path');
const fs=require('node:fs');

module.exports=function startServer(){
  const local=path.resolve(__dirname,'..','.venv','Scripts','python.exe');
  const python=process.env.DJ_PYTHON||(fs.existsSync(local)?local:'python');
  const py=spawn(python,['-B','tests/account_server.py'],{
    cwd:path.resolve(__dirname,'..'),windowsHide:true,stdio:['ignore','pipe','inherit'],
  });
  const ready=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Test server did not start')),15000);
    timer.unref();
    py.once('error',reject);
    py.once('exit',()=>reject(Error('Test server exited too soon')));
    readline.createInterface({input:py.stdout}).once('line',line=>{
      clearTimeout(timer);
      if(!line.startsWith('http://127.0.0.1:'))return reject(Error('Unexpected server URL'));
      resolve(line);
    });
  });
  return {ready,kill:()=>py.kill()};
};
