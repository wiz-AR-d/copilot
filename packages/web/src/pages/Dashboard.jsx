import React from 'react';
import { PhoneCall, CheckCircle, AlertCircle, BarChart3, Clock } from 'lucide-react';

const KPICard = ({ title, value, subtitle, icon: Icon, color }) => (
  <div className="kpi-card">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '13px', fontWeight: '500', marginBottom: '8px' }}>{title}</p>
        <h3 style={{ fontSize: '28px', fontWeight: 'bold', color: 'var(--text-primary)', marginBottom: '4px' }}>{value}</h3>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{subtitle}</p>
      </div>
      <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `rgba(${color}, 0.1)`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: `rgb(${color})` }}>
        <Icon size={20} />
      </div>
    </div>
  </div>
);

const Dashboard = ({ user }) => {
  // Mock data for the dashboard
  const mockCalls = [
    { id: '1', date: 'Oct 24, 2:30 PM', playbook: 'Newton School', duration: '14m 20s', score: '85%', status: 'Closed-Won' },
    { id: '2', date: 'Oct 24, 11:15 AM', playbook: 'B2B SaaS', duration: '22m 45s', score: '92%', status: 'Follow-up' },
    { id: '3', date: 'Oct 23, 4:00 PM', playbook: 'Real Estate', duration: '08m 10s', score: '45%', status: 'Lost' },
    { id: '4', date: 'Oct 23, 1:45 PM', playbook: 'Newton School', duration: '31m 05s', score: '100%', status: 'Closed-Won' },
    { id: '5', date: 'Oct 22, 10:30 AM', playbook: 'Insurance', duration: '12m 30s', score: '78%', status: 'Follow-up' },
  ];

  return (
    <div style={{ padding: '40px', maxWidth: '1200px', margin: '0 auto' }}>
      
      <header style={{ marginBottom: '40px' }}>
        <h1 style={{ fontSize: '32px', fontWeight: 'bold', marginBottom: '8px' }}>Welcome back, {user?.email?.split('@')[0]}</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Here's an overview of your sales performance this week.</p>
      </header>

      {/* KPI Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '24px', marginBottom: '40px' }}>
        <KPICard 
          title="Total Calls Assisted" 
          value="42" 
          subtitle="+12% from last week" 
          icon={PhoneCall} 
          color="99, 102, 241" // Indigo
        />
        <KPICard 
          title="Avg. Checklist Completion" 
          value="84%" 
          subtitle="Top 10% of team" 
          icon={CheckCircle} 
          color="16, 185, 129" // Emerald
        />
        <KPICard 
          title="Top Objection" 
          value="Fees / Pricing" 
          subtitle="Faced in 65% of calls" 
          icon={AlertCircle} 
          color="244, 63, 94" // Rose
        />
        <KPICard 
          title="Avg. Sentiment Score" 
          value="7.2/10" 
          subtitle="Based on SER analytics" 
          icon={BarChart3} 
          color="168, 85, 247" // Purple
        />
      </div>

      {/* Recent Calls Section */}
      <div className="glass-panel" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 'bold' }}>Recent Call Logs</h2>
          <button style={{ background: 'transparent', border: '1px solid var(--border-medium)', color: 'var(--text-primary)', padding: '6px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' }}>View All</button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Playbook Used</th>
                <th>Duration</th>
                <th>Adherence Score</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {mockCalls.map(call => (
                <tr key={call.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Clock size={14} color="var(--text-muted)" />
                      {call.date}
                    </div>
                  </td>
                  <td>
                    <span style={{ background: 'rgba(99, 102, 241, 0.1)', color: 'var(--accent-indigo)', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: '500' }}>
                      {call.playbook}
                    </span>
                  </td>
                  <td>{call.duration}</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ flex: 1, height: '6px', background: 'var(--bg-control)', borderRadius: '3px', overflow: 'hidden', width: '60px' }}>
                        <div style={{ width: call.score, height: '100%', background: 'var(--accent-emerald)' }}></div>
                      </div>
                      <span style={{ fontSize: '13px', fontWeight: 'bold' }}>{call.score}</span>
                    </div>
                  </td>
                  <td>
                    <span style={{ 
                      color: call.status === 'Closed-Won' ? 'var(--accent-emerald)' : call.status === 'Follow-up' ? 'var(--accent-purple)' : 'var(--accent-rose)',
                      fontWeight: '500'
                    }}>
                      {call.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
