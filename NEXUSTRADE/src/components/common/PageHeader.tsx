import React from 'react';

export const PageHeader: React.FC<{ title: string; description?: string; action?: React.ReactNode; eyebrow?: string }> = ({ title, description, action, eyebrow }) => (
  <div className="page-heading">
    <div>
      {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
      <h1 className="page-title">{title}</h1>
      {description && <p className="page-subtitle">{description}</p>}
    </div>
    {action && <div className="page-heading-action">{action}</div>}
  </div>
);
