import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const readers:Record<string,string>={
  'pdf.worker.min.mjs':'pdfjs-dist/build/pdf.worker.min.mjs',
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
};
for(const lang of ['eng','hin','mar']){
  readers[lang+'.traineddata.gz']='@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz';
}
const readAsset=(file:string)=>readFileSync('node_modules/'+readers[file]);

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(),{
    name:'tlc-document-readers',
    generateBundle(){
      for(const file of Object.keys(readers))this.emitFile({type:'asset',fileName:'readers/'+file,source:readAsset(file)});
    },
    configureServer(server){
      server.middlewares.use('/readers',(req,res,next)=>{
        const file=req.url?.slice(1)||'';
        if(!Object.hasOwn(readers,file))return next();
        res.setHeader('Content-Type',file.endsWith('.gz')?'application/gzip':'text/javascript');
        res.end(readAsset(file));
      });
    },
  }],
  define:
    command === 'build'
      ? {
          'import.meta.env.DEV': false,
          'import.meta.env.PROD': true,
          'import.meta.env.MODE': JSON.stringify('production'),
        }
      : undefined,
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('tesseract')) return 'vendor-ocr';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
}));
