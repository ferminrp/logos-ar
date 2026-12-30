import { AppLink as Link } from "@/components/app-link"
import { ArrowUpRight } from "lucide-react"
import { getEntityLogoUrl } from "@/lib/entity-logo"
import type { EntityRecord } from "@/lib/entity-index"
import {
  getLogoAssetInfo,
  logoThumbPath,
} from "@/lib/logo-assets"
import { cn } from "@/lib/utils"

interface EntityPreviewCardProps {
  entity: EntityRecord
}

export function EntityPreviewCard({ entity }: EntityPreviewCardProps) {
  // 64px thumbnail (isotipo when there is one); remote favicons at 2x the 24px slot.
  const thumb = logoThumbPath(entity.slug)
  const src = thumb ?? getEntityLogoUrl(entity, 64)
  const darkTile = thumb !== null && getLogoAssetInfo(entity.slug).thumbTone === "light"

  return (
    <Link
      href={`/logo/${entity.slug}`}
      className="group -mx-2 -my-1.5 flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-card"
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-[0.7rem]",
          darkTile ? "magnet-logo--dark" : "bg-white"
        )}
      >
        <img
          loading="lazy"
          decoding="async"
          src={src}
          alt=""
          width={24}
          height={24}
          className="size-6 object-contain"
          referrerPolicy="no-referrer"
        />
      </span>
      <h3 className="min-w-0 flex-1 truncate text-sm font-medium text-foreground group-hover:text-primary">
        {entity.name}
      </h3>
      <ArrowUpRight
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </Link>
  )
}
