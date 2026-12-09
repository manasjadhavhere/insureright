const fs=require('node:fs');
fs.cpSync('public','dist',{recursive:true});
fs.cpSync('assets','dist/assets',{recursive:true});
