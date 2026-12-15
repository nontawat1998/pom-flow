import Image from "next/image";
export function Brand({ markOnly = false }: { markOnly?: boolean } = {}) {
  return (
    <span className="brand-lockup">
      <Image
        src="/brand/pom-flow-transparent.png"
        width={38}
        height={38}
        alt={markOnly ? "POM Flow" : ""}
        priority
        unoptimized
      />
      {!markOnly && <span>POM Flow</span>}
    </span>
  );
}
