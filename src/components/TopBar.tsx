interface TopBarProps {
  onUploadClick: () => void;
}

export function TopBar({ onUploadClick }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-6 md:px-10">
        <a
          href="#studio"
          className="font-display text-xl font-medium tracking-tight text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          Cadence
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm text-ink-muted" aria-label="Primary">
          <a
            href="#studio"
            className="transition-colors hover:text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            Studio
          </a>
          <a
            href="#gallery"
            className="transition-colors hover:text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            Gallery
          </a>
          <a
            href="#library"
            className="transition-colors hover:text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            Library
          </a>
          <a
            href="#about"
            className="transition-colors hover:text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            About
          </a>
        </nav>

        <button
          type="button"
          onClick={onUploadClick}
          className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-canvas transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Upload Photo
        </button>
      </div>
    </header>
  );
}
