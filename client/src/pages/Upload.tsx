import { useState, useCallback } from "react";
import { useUploadVideo } from "@/hooks/use-api";
import { TacticalCard, TacticalButton } from "@/components/ui/tactical-components";
import { useDropzone } from "react-dropzone";
import { Upload as UploadIcon, FileVideo, CheckCircle, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Upload() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const uploadVideo = useUploadVideo();

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFile(acceptedFiles[0]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'video/mp4': ['.mp4'],
      'video/avi': ['.avi'],
      'video/quicktime': ['.mov'],
    },
    maxFiles: 1
  });

  const handleUpload = () => {
    if (!file) return;
    const formData = new FormData();
    formData.append('video', file);
    if (title.trim()) formData.append('title', title.trim());
    uploadVideo.mutate(formData as any, {
      onSuccess: () => { setFile(null); setTitle(''); }
    });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-widest text-white">Data Ingest</h2>
        <p className="text-muted-foreground text-sm">Upload surveillance footage for automated AI analysis.</p>
      </div>

      <TacticalCard className="p-8">
        <div 
          {...getRootProps()} 
          className={cn(
            "border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors duration-200 flex flex-col items-center justify-center",
            isDragActive ? "border-primary bg-primary/10" : "border-border hover:border-primary/50 hover:bg-secondary/30",
            file && "border-primary/50 bg-secondary/20"
          )}
        >
          <input {...getInputProps()} />
          
          {file ? (
            <div className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center text-primary">
                <FileVideo className="w-8 h-8" />
              </div>
              <div>
                <p className="text-lg font-bold text-white">{file.name}</p>
                <p className="text-sm text-muted-foreground font-mono">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
              </div>
              <TacticalButton variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); setFile(null); }}>
                <X className="w-4 h-4 mr-2" /> CLEAR SELECTION
              </TacticalButton>
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                <UploadIcon className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-bold text-white">DROP SECURE FILE HERE</p>
                <p className="text-sm text-muted-foreground">or click to browse local filesystem</p>
              </div>
              <p className="text-xs font-mono text-muted-foreground bg-background px-3 py-1 border border-border mt-4">
                SUPPORTED: .MP4, .AVI, .MOV | MAX SIZE: 500MB
              </p>
            </div>
          )}
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-mono text-muted-foreground uppercase mb-1 block">Title (optional)</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={file?.name || 'Enter a label for this footage'}
              className="w-full bg-background border border-border text-white text-sm px-3 py-2 font-mono focus:outline-none focus:border-primary"
            />
          </div>
          <div className="flex justify-end">
            <TacticalButton
              disabled={!file || uploadVideo.isPending}
              onClick={handleUpload}
              className="w-full sm:w-auto"
            >
            {uploadVideo.isPending ? (
              <span className="flex items-center gap-2"><span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" /> UPLOADING & INITIATING AI...</span>
            ) : uploadVideo.isSuccess ? (
              <span className="flex items-center gap-2 text-white"><CheckCircle className="w-5 h-5" /> PIPELINE ACTIVE</span>
            ) : (
              <span className="flex items-center gap-2"><UploadIcon className="w-5 h-5" /> TRANSMIT TO PIPELINE</span>
            )}
            </TacticalButton>
          </div>
        </div>
      </TacticalCard>

      <div className="grid grid-cols-3 gap-4 text-xs font-mono text-muted-foreground">
        <div className="border border-border/50 p-4 bg-card/30">
          <p className="text-primary mb-1 font-bold">1. EXTRACTION</p>
          <p>FFmpeg isolates keyframes at 5fps for processing.</p>
        </div>
        <div className="border border-border/50 p-4 bg-card/30">
          <p className="text-primary mb-1 font-bold">2. VISION & NLP</p>
          <p>YOLOv8 + Whisper identify objects & transcribe audio.</p>
        </div>
        <div className="border border-border/50 p-4 bg-card/30">
          <p className="text-primary mb-1 font-bold">3. CLASSIFICATION</p>
          <p>BERT classifies transcribed speech against threat dict.</p>
        </div>
      </div>
    </div>
  );
}
