export function LogoMark({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 51 51"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M33.5 0.5V9H42V17.5H50.5V50.5H38.75V29.25H12.25V50.5H0.5V17.5H9V9H17.5V0.5H33.5ZM16.5 21.75H34.5V12.25H16.5V21.75Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function PixelArrow({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.9995 25H8.99951V21H12.9995V25Z" fill="currentColor" />
      <path d="M16.9995 21H12.9995V17H16.9995V21Z" fill="currentColor" />
      <path d="M20.9995 17H16.9995V13H20.9995V17Z" fill="currentColor" />
      <path d="M16.9995 13H12.9995V9H16.9995V13Z" fill="currentColor" />
      <path d="M12.9995 9H8.99951V5H12.9995V9Z" fill="currentColor" />
    </svg>
  );
}
