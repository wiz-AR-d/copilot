import React, { useState } from 'react';
import { Book, CheckSquare, MessageSquare, Plus, Edit2, ShieldAlert } from 'lucide-react';

const Playbooks = () => {
  const [activePlaybook, setActivePlaybook] = useState('newtonschool');
  const [activeTab, setActiveTab] = useState('checklist');

  const playbooks = [
    { id: 'newtonschool', name: 'Newton School Admissions', status: 'Active' },
    { id: 'saas', name: 'B2B SaaS Sales', status: 'Active' },
    { id: 'realestate', name: 'Real Estate Leads', status: 'Draft' },
  ];

  const checklists = {
    newtonschool: [
      "Confirm candidate's graduation year and degree.",
      "Ask about current role or coding experience.",
      "Explain the Pay After Placement (PAP) model.",
      "Highlight the 1-on-1 mentorship program.",
      "Address any doubts about the entrance test.",
      "Push for enrollment in the upcoming cohort."
    ],
    saas: [
      "Identify the primary business pain point.",
      "Confirm budget and decision-making timeline.",
      "Demo the core automation feature.",
      "Discuss enterprise integration options.",
      "Schedule a technical deep-dive follow-up."
    ],
    realestate: [
      "Confirm preferred location and property type.",
      "Determine budget range and financing status.",
      "Highlight amenities and proximity to schools/transit.",
      "Schedule a physical or virtual site visit."
    ]
  };

  const guidelines = {
    newtonschool: "Address fees by breaking down the EMI options. Emphasize that the UGC degree program gives them an alumni network and official university backing. Always mention that placement support is guaranteed for 1 year.",
    saas: "If they object on price, pivot to the ROI calculator. Highlight that implementation takes less than 2 weeks. Mention the SOC2 compliance if security is brought up.",
    realestate: "Focus on the upcoming infrastructure projects in the area to justify the price. Mention that inventory is moving fast to create urgency."
  };

  return (
    <div style={{ padding: '40px', maxWidth: '1200px', margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100vh', boxSizing: 'border-box' }}>
      
      <header style={{ marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexShrink: 0 }}>
        <div>
          <h1 style={{ fontSize: '32px', fontWeight: 'bold', marginBottom: '8px' }}>Playbooks Library</h1>
          <p style={{ color: 'var(--text-secondary)' }}>Review your organization's call checklists and RAG guidelines.</p>
        </div>
        <button style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--accent-indigo)', color: 'white', border: 'none', padding: '10px 16px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>
          <Plus size={18} />
          Create Playbook
        </button>
      </header>

      <div style={{ display: 'flex', gap: '32px', flex: 1, minHeight: 0 }}>
        
        {/* Playbook List */}
        <div style={{ width: '280px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto' }}>
          <h3 style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>Your Playbooks</h3>
          
          {playbooks.map(pb => (
            <div 
              key={pb.id}
              onClick={() => setActivePlaybook(pb.id)}
              style={{ 
                padding: '16px', 
                background: activePlaybook === pb.id ? 'var(--bg-control)' : 'var(--bg-surface)', 
                border: `1px solid ${activePlaybook === pb.id ? 'var(--accent-indigo)' : 'var(--border-light)'}`,
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Book size={18} color={activePlaybook === pb.id ? 'var(--accent-indigo)' : 'var(--text-muted)'} />
                <span style={{ fontWeight: '500', color: activePlaybook === pb.id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{pb.name}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Playbook Editor Area */}
        <div className="glass-panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          
          {/* Editor Header / Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', padding: '0 24px', background: 'rgba(0,0,0,0.2)', flexShrink: 0 }}>
            <button 
              onClick={() => setActiveTab('checklist')}
              style={{ 
                display: 'flex', alignItems: 'center', gap: '8px', padding: '20px 8px', background: 'transparent', border: 'none',
                color: activeTab === 'checklist' ? 'var(--text-primary)' : 'var(--text-secondary)',
                borderBottom: `2px solid ${activeTab === 'checklist' ? 'var(--accent-indigo)' : 'transparent'}`,
                fontWeight: activeTab === 'checklist' ? '600' : '500',
                cursor: 'pointer',
                marginRight: '24px'
              }}
            >
              <CheckSquare size={18} />
              Milestone Checklist
            </button>
            <button 
              onClick={() => setActiveTab('guidelines')}
              style={{ 
                display: 'flex', alignItems: 'center', gap: '8px', padding: '20px 8px', background: 'transparent', border: 'none',
                color: activeTab === 'guidelines' ? 'var(--text-primary)' : 'var(--text-secondary)',
                borderBottom: `2px solid ${activeTab === 'guidelines' ? 'var(--accent-indigo)' : 'transparent'}`,
                fontWeight: activeTab === 'guidelines' ? '600' : '500',
                cursor: 'pointer'
              }}
            >
              <MessageSquare size={18} />
              RAG Guidelines
            </button>
          </div>

          {/* Editor Content */}
          <div style={{ padding: '32px', flex: 1, overflowY: 'auto' }}>
            
            {/* View-Only Banner */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)', padding: '12px 16px', borderRadius: '8px', marginBottom: '24px' }}>
              <ShieldAlert size={18} color="#f59e0b" />
              <span style={{ fontSize: '13px', color: '#fbbf24' }}>You have <strong>Rep</strong> access. Playbook editing is restricted to Managers. This is a read-only view.</span>
            </div>

            {activeTab === 'checklist' ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ fontSize: '18px', fontWeight: 'bold' }}>Call Checklist</h3>
                  <button disabled style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--text-muted)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'not-allowed' }}>
                    <Edit2 size={14} /> Edit Steps
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {checklists[activePlaybook]?.map((step, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', padding: '16px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-light)', borderRadius: '8px' }}>
                      <div style={{ width: '24px', height: '24px', borderRadius: '6px', background: 'var(--bg-control)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>
                        {idx + 1}
                      </div>
                      <p style={{ fontSize: '14px', lineHeight: '1.5', marginTop: '2px' }}>{step}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ fontSize: '18px', fontWeight: 'bold' }}>Sales Guidelines (RAG Source)</h3>
                  <button disabled style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--text-muted)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'not-allowed' }}>
                    <Edit2 size={14} /> Edit Text
                  </button>
                </div>
                <div style={{ padding: '24px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-light)', borderRadius: '8px', minHeight: '300px' }}>
                  <p style={{ fontSize: '15px', lineHeight: '1.7', color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                    {guidelines[activePlaybook]}
                  </p>
                </div>
              </div>
            )}
            
          </div>
        </div>
      </div>
    </div>
  );
};

export default Playbooks;
