import React, { useState, useRef } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertCircle, Loader2, Sparkles, Database } from 'lucide-react';

const API_BASE = 'http://localhost:3000';

export default function DualDropzone({ activePlaybook, onIngestionComplete }) {
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);
  const [statusA, setStatusA] = useState(null); // { type: 'success' | 'error', msg: '' }
  const [statusB, setStatusB] = useState(null);

  const fileInputRefA = useRef(null);
  const fileInputRefB = useRef(null);

  const handleUploadA = async (file) => {
    if (!file) return;
    setLoadingA(true);
    setStatusA(null);

    const formData = new FormData();
    formData.append('file', file);
    if (activePlaybook?.id) {
      formData.append('playbook_id', activePlaybook.id);
    } else if (activePlaybook?.name) {
      formData.append('playbook_name', activePlaybook.name);
    }

    try {
      const res = await fetch(`${API_BASE}/api/ingest/playbook`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to ingest behavioral rules.');

      setStatusA({
        type: 'success',
        msg: `Extracted ${data.extracted_data?.checklist_steps?.length || 0} stages & ${data.extracted_data?.category_rules?.length || 0} behavioral rules!`
      });
      if (onIngestionComplete) onIngestionComplete('behavioral');
    } catch (err) {
      setStatusA({ type: 'error', msg: err.message });
    } finally {
      setLoadingA(false);
    }
  };

  const handleUploadB = async (file) => {
    if (!file) return;
    setLoadingB(true);
    setStatusB(null);

    const playbookIdentifier = activePlaybook?.name?.toLowerCase().replace(/\s+/g, '_') || 'default';
    const formData = new FormData();
    formData.append('file', file);
    formData.append('playbook', playbookIdentifier);

    try {
      const res = await fetch(`${API_BASE}/api/ingest/rag`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to ingest factual knowledge.');

      setStatusB({
        type: 'success',
        msg: `Generated & pushed ${data.chunksInserted || 0} Parent-Child chunks to Qdrant Cloud!`
      });
      if (onIngestionComplete) onIngestionComplete('rag');
    } catch (err) {
      setStatusB({ type: 'error', msg: err.message });
    } finally {
      setLoadingB(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '28px' }}>
      
      {/* Dropzone A: Behavioral Sales Manuals */}
      <div 
        onClick={() => !loadingA && fileInputRefA.current?.click()}
        style={{
          border: '2px dashed rgba(168, 85, 247, 0.35)',
          borderRadius: '16px',
          background: 'rgba(168, 85, 247, 0.04)',
          padding: '24px',
          cursor: loadingA ? 'wait' : 'pointer',
          transition: 'all 0.2s ease',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative'
        }}
        className="dropzone-card"
      >
        <input 
          type="file" 
          ref={fileInputRefA} 
          style={{ display: 'none' }} 
          accept=".pdf,.docx,.txt,.md"
          onChange={(e) => handleUploadA(e.target.files?.[0])}
        />
        
        <div style={{
          width: '48px', height: '48px', borderRadius: '12px',
          background: 'rgba(168, 85, 247, 0.15)', color: '#c084fc',
          display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px'
        }}>
          {loadingA ? <Loader2 size={24} className="spin-animate" /> : <Sparkles size={24} />}
        </div>

        <h4 style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: '600', color: '#f3f4f6' }}>
          Dropzone A: Sales Manual (Behavioral)
        </h4>
        <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#9ca3af', lineHeight: '1.4' }}>
          Upload PDF/Word sales guidelines. Gemini 2.5 extracts Stages, Categories & Reflex Bypasses into Supabase.
        </p>

        {loadingA && (
          <span style={{ fontSize: '12px', color: '#c084fc', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Loader2 size={14} className="spin-animate" /> Extracting rules with Gemini AI...
          </span>
        )}

        {statusA?.type === 'success' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontSize: '12px', marginTop: '4px' }}>
            <CheckCircle2 size={14} /> {statusA.msg}
          </div>
        )}
        {statusA?.type === 'error' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f87171', fontSize: '12px', marginTop: '4px' }}>
            <AlertCircle size={14} /> {statusA.msg}
          </div>
        )}
      </div>

      {/* Dropzone B: Product Specs & RAG Knowledge */}
      <div 
        onClick={() => !loadingB && fileInputRefB.current?.click()}
        style={{
          border: '2px dashed rgba(56, 189, 248, 0.35)',
          borderRadius: '16px',
          background: 'rgba(56, 189, 248, 0.04)',
          padding: '24px',
          cursor: loadingB ? 'wait' : 'pointer',
          transition: 'all 0.2s ease',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative'
        }}
        className="dropzone-card"
      >
        <input 
          type="file" 
          ref={fileInputRefB} 
          style={{ display: 'none' }} 
          accept=".pdf,.docx,.txt,.md"
          onChange={(e) => handleUploadB(e.target.files?.[0])}
        />
        
        <div style={{
          width: '48px', height: '48px', borderRadius: '12px',
          background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8',
          display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px'
        }}>
          {loadingB ? <Loader2 size={24} className="spin-animate" /> : <Database size={24} />}
        </div>

        <h4 style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: '600', color: '#f3f4f6' }}>
          Dropzone B: Product Docs (Factual RAG)
        </h4>
        <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#9ca3af', lineHeight: '1.4' }}>
          Upload Pricing, FAQs & Product Specs. Slices Parent-Child chunks & embeds to Qdrant Cloud.
        </p>

        {loadingB && (
          <span style={{ fontSize: '12px', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Loader2 size={14} className="spin-animate" /> Embedding & syncing to Qdrant...
          </span>
        )}

        {statusB?.type === 'success' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontSize: '12px', marginTop: '4px' }}>
            <CheckCircle2 size={14} /> {statusB.msg}
          </div>
        )}
        {statusB?.type === 'error' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f87171', fontSize: '12px', marginTop: '4px' }}>
            <AlertCircle size={14} /> {statusB.msg}
          </div>
        )}
      </div>

    </div>
  );
}
