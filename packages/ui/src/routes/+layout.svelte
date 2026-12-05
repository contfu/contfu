<script lang="ts">
  import { Button } from "#lib/components/ui/button";
  import { ModeWatcher } from "mode-watcher";
  import { page } from "$app/state";
  import "../app.css";

  const destinations = [
    { url: "/", label: "dashboard" },
    { url: "/items", label: "items" },
    { url: "/collections", label: "collections" },
  ];

  let { children } = $props();
</script>

<ModeWatcher modeStorageKey="theme" defaultMode="dark" />
<div class="flex min-h-screen flex-col">
  <nav class="border-b border-border bg-card">
    <div class="page-shell flex flex-wrap items-center gap-1 py-2 text-sm">
      <a href="/" aria-label="Contfu home" class="mr-1 flex items-center gap-2 sm:mr-4">
        <img src="/favicon.svg" alt="" class="h-5 w-auto" />
        <span class="hidden font-semibold tracking-tight sm:inline">contfu</span>
      </a>
      {#each destinations as destination (destination.url)}
        {@const exact = page.url.pathname === destination.url}
        {@const active = exact || page.url.pathname.startsWith(destination.url + "/")}
        <Button
          href={destination.url}
          aria-current={exact ? "page" : active ? "location" : undefined}
          variant={active ? "secondary" : "ghost"}
          size="sm"
        >
          {destination.label}
        </Button>
      {/each}
    </div>
  </nav>
  <main class="flex-1">{@render children()}</main>
</div>
