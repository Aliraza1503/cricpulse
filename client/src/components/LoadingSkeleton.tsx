import React from 'react';

export const LoadingSkeleton: React.FC = () => {
  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
      <div className="h-28 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
      <div className="h-12 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
      <div className="h-32 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="h-80 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
          <div className="h-64 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
        </div>
        <div className="h-[590px] animate-pulse rounded-xl border border-slate-800 bg-slate-900/70 xl:col-span-4" />
      </div>
    </div>
  );
};
