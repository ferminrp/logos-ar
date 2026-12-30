"use client"

import { AppLink as Link } from "@/components/app-link"
import { CategorySection } from "@/components/category-section"
import { FaqSection } from "@/components/faq-section"
import { FlagsSection } from "@/components/flags-section"
import { LogoMagnet } from "@/components/logo-magnet"
import { SiteFooter } from "@/components/site-footer"
import { Button } from "@/components/ui/button"
import { categories } from "@/lib/logos-data"
import { flags } from "@/lib/flags-data"

export function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <main>
        <LogoMagnet>
          <div
            className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 lg:px-8"
            data-search-hide
          >
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-3xl font-bold tracking-[-0.035em] text-foreground">
                Todo el catálogo
              </h2>
              <Button asChild variant="outline" size="touch" className="rounded-full">
                <Link href="/docs">Documentación API</Link>
              </Button>
            </div>
            <div className="space-y-10">
              {categories.map((category) => (
                <CategorySection key={category.id} category={category} />
              ))}
              <FlagsSection flags={flags} />
            </div>
          </div>
        </LogoMagnet>
      </main>

      <div data-search-hide>
        <FaqSection limit={4} />

        <SiteFooter />
      </div>
    </div>
  )
}
