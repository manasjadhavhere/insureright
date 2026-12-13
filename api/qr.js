module.exports=async(req,res)=>{
  const origin=process.env.PUBLIC_URL || (process.env.VERCEL?'https://'+req.headers.host:req.app.locals.origin);
  res.setHeader('Cache-Control','private, no-store');
  try {
    res.setHeader('Content-Type','image/svg+xml');
    res.end(await require('qrcode').toString(origin+'/play',{type:'svg',margin:4}));
  } catch {
    res.status(500).send('QR unavailable');
  }
};
