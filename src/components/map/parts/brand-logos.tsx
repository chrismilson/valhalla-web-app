export function BrandLogos() {
  return (
    <div className="absolute bottom-[calc(1rem+var(--safe-bottom))] left-[calc(0.75rem+var(--safe-left))] z-10 hidden items-center gap-2 lg:flex">
      <a
        href="https://github.com/valhalla/valhalla"
        target="_blank"
        rel="noreferrer"
      >
        <div className="valhalla-logo" />
      </a>
    </div>
  );
}
