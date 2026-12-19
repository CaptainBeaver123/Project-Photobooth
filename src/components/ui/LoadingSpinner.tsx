import React from 'react';

export const LoadingSpinner: React.FC<{ label?: string; className?: string }> = ({
  label = 'Loading...',
  className = '',
}) => (
  <div className={`flex flex-col items-center justify-center gap-3 py-10 ${className}`}>
    <div className="h-9 w-9 animate-spin rounded-full border-3 border-[#A78BFA]/30 border-t-[#8B5CF6]" />
    {label && <p className="text-sm font-medium text-[#77768A]">{label}</p>}
  </div>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#25243A]/15 bg-white/60 px-6 py-12 text-center">
    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDE9FE] text-[#8B5CF6]">
      {icon}
    </div>
    <h3 className="text-lg font-bold text-[#25243A]">{title}</h3>
    <p className="mt-1.5 max-w-md text-sm text-[#77768A]">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);
