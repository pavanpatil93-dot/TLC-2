export async function readListingPage(file:File,pageNumber:number,language:string,status:(s:string)=>void,signal:AbortSignal){
  if(!file.size||file.size>12*1024*1024)throw Error('Use a file up to 12 MB.');
  if(!Number.isSafeInteger(pageNumber)||pageNumber<1)throw Error('Choose a valid page number.');
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const ascii=String.fromCharCode(...header);
  const canvas=document.createElement('canvas');
  let pages=1;
  signal.throwIfAborted();
  if(ascii.startsWith('%PDF-')){
    status('Reading PDF page…');
    const pdf=await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc='/readers/pdf.worker.min.mjs';
    const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,maxImageSize:16000000,disableFontFace:true});
    const stop=()=>{void task.destroy();};
    signal.addEventListener('abort',stop,{once:true});
    try{
      signal.throwIfAborted();
      const doc=await task.promise;
      pages=doc.numPages;
      if(pageNumber>pages)throw Error('Choose a page from 1 to '+pages+'.');
      const page=await doc.getPage(pageNumber);
      const content=await page.getTextContent();
      let text='';
      for(const item of content.items){
        if('str' in item)text+=item.str+(item.hasEOL?'\n':' ');
      }
      if(text.trim())return {text:text.trim(),pages,ocr:false};
      signal.throwIfAborted();
      const size=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(3,2200/Math.max(size.width,size.height))});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:canvas.getContext('2d')!,viewport}).promise;
    }finally{
      signal.removeEventListener('abort',stop);
      await task.destroy();
    }
  }else{
    if(!(ascii.startsWith('\xff\xd8\xff')||ascii.startsWith('\x89PNG\r\n\x1a\n')||
        (ascii.startsWith('RIFF')&&ascii.endsWith('WEBP'))))throw Error('Use PDF, JPEG, PNG or WebP.');
    const image=await createImageBitmap(file);
    try{
      const scale=Math.min(1,2200/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*scale));
      canvas.height=Math.max(1,Math.round(image.height*scale));
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
    }finally{image.close();}
  }
  signal.throwIfAborted();
  status('Loading text recognition…');
  const {createWorker}=await import('tesseract.js');
  const root=location.origin+'/readers';
  const worker=await createWorker(['hin','mar'].includes(language)?[language,'eng']:['eng'],1,{
    workerPath:root+'/worker.min.js',corePath:root+'/tesseract-core-lstm.wasm.js',
    langPath:root,workerBlobURL:false,cacheMethod:'none',
    logger:m=>{if(m.status==='recognizing text')status('Reading image · '+Math.round(m.progress*100)+'%');},
  });
  const cancel=()=>{void worker.terminate();};
  signal.addEventListener('abort',cancel,{once:true});
  try{
    signal.throwIfAborted();
    const {data}=await worker.recognize(canvas);
    return {text:data.text.trim(),pages,ocr:true};
  }finally{
    signal.removeEventListener('abort',cancel);
    await worker.terminate();
  }
}
