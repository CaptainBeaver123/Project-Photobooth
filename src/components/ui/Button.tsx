import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  iconLeft,
  iconRight,
  className = '',
  disabled,
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-full transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]/50 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]';

  const variants = {
    primary:
      'bg-gradient-to-r from-[#FB7185] via-[#C084FC] to-[#8B5CF6] text-white shadow-[0_10px_28px_-6px_rgba(139,92,246,0.45)] hover:shadow-[0_14px_32px_-6px_rgba(251,113,133,0.5)] hover:brightness-105',
    secondary:
      'bg-[#25243A] text-white shadow-sm hover:bg-[#353352]',
    outline:
      'bg-white/90 text-[#25243A] border border-[#25243A]/12 shadow-xs hover:bg-white hover:border-[#8B5CF6]/40',
    ghost:
      'bg-transparent text-[#77768A] hover:text-[#25243A] hover:bg-[#25243A]/5',
    danger:
      'bg-rose-500 text-white shadow-sm hover:bg-rose-600',
  };

  const sizes = {
    sm: 'text-xs px-3.5 py-2',
    md: 'text-sm px-5 py-2.5',
    lg: 'text-base px-6 py-3',
    xl: 'text-sm sm:text-base tracking-wide px-8 py-4',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        iconLeft
      )}
      <span>{children}</span>
      {!loading && iconRight}
    </button>
  );
};
