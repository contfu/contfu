<script lang="ts">
  import { error } from "@sveltejs/kit";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/state";
  import { getItemFilesQuery, getItemByIdQuery } from "#lib/remote/items.remote";
  import { Button } from "#lib/components/ui/button";
  import * as Card from "#lib/components/ui/card";
  import * as HoverCard from "#lib/components/ui/hover-card";
  import * as Table from "#lib/components/ui/table";
  import { subscribeLiveEvent } from "#lib/live/event-source";
  import { isItemIdentity, itemIdentityKey, type Inline } from "@contfu/core";
  import type { FileData, ItemData } from "@contfu/contfu";
  import { onMount } from "svelte";

  const FILE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
  const CANDIDATE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;

  const [loadedItem, files] = $derived(
    await Promise.all([getItemByIdQuery(page.params.id), getItemFilesQuery(page.params.id)]),
  );

  const item = $derived.by(() => {
    if (!loadedItem) error(404, "Item not found");
    return loadedItem;
  });

  const itemProps = $derived((item.props ?? {}) as Record<string, unknown>);
  const itemLocale = $derived(typeof itemProps.$locale === "string" ? itemProps.$locale : null);
  const typedFiles = $derived(files as FileData[]);
  const fileIdSet = $derived(new Set(typedFiles.map((a) => a.id)));
  const idsToCheck = $derived.by(() => {
    const candidateIds = new Set<string>();
    const identityIds = new Set<string>();
    const addCandidate = (candidate: unknown) => {
      if (isItemIdentity(candidate)) {
        const identity = itemIdentityKey(candidate);
        candidateIds.add(identity);
        identityIds.add(identity);
      } else if (typeof candidate === "string") {
        candidateIds.add(candidate);
      }
    };
    for (const val of Object.values(itemProps)) {
      if (Array.isArray(val) && !isItemIdentity(val)) {
        for (const elem of val) addCandidate(elem);
      } else {
        addCandidate(val);
      }
    }

    return [...candidateIds].filter(
      (v) =>
        identityIds.has(v) ||
        (!v.startsWith("http://") &&
          !v.startsWith("https://") &&
          !fileIdSet.has(v) &&
          CANDIDATE_ID_RE.test(v)),
    );
  });
  const lookupResults = $derived(await Promise.all(
    idsToCheck.map((id) =>
      getItemByIdQuery(id)
        .then((found) => (found ? ([id, found] as const) : null))
        .catch(() => null),
    ),
  ));
  const linkedItems = $derived(
    Object.fromEntries(
      lookupResults.filter((r): r is readonly [string, ItemData] => r !== null),
    ),
  );
  let fileMap = $derived(new Map(typedFiles.map((a) => [a.id, a])));
  let linkedItemMap = $derived(new Map(Object.entries(linkedItems) as [string, ItemData][]));

  function linkedItemKey(value: unknown): string | null {
    return isItemIdentity(value) ? itemIdentityKey(value) : typeof value === "string" ? value : null;
  }

  function linkedItem(value: unknown): ItemData | null {
    const key = linkedItemKey(value);
    return key === null ? null : (linkedItemMap.get(key) ?? null);
  }

  function linkedItemHref(value: unknown): string {
    const key = linkedItemKey(value);
    return `/items/${key === null ? "" : isItemIdentity(value) ? encodeURIComponent(key) : key}`;
  }

  function linkedItemTitle(item: ItemData): string {
    const props = (item.props ?? {}) as Record<string, unknown>;
    const v = props.title ?? props.name;
    if (typeof v === "string") return v;
    return String(item.id);
  }

  function linkedItemIconUrl(item: ItemData): string | null {
    const props = (item.props ?? {}) as Record<string, unknown>;
    const v = props.icon ?? props.image;
    if (typeof v !== "string" || !v) return null;
    if (v.startsWith("http://") || v.startsWith("https://")) return v;
    if (FILE_ID_RE.test(v)) return `/files/${v}`;
    return null;
  }
  let propsView = $state<"pairs" | "json">("pairs");
  let contentView = $state<"rendered" | "json">("rendered");

  const PROPS_VIEW_KEY = "contfu:item-detail:props-view";
  const CONTENT_VIEW_KEY = "contfu:item-detail:content-view";

  onMount(() => {
    const storedPropsView = localStorage.getItem(PROPS_VIEW_KEY);
    if (storedPropsView === "pairs" || storedPropsView === "json") {
      propsView = storedPropsView;
    }

    const storedContentView = localStorage.getItem(CONTENT_VIEW_KEY);
    if (storedContentView === "rendered" || storedContentView === "json") {
      contentView = storedContentView;
    }
  });

  onMount(() => {
    return subscribeLiveEvent("data-changed-batch", () => {
      void invalidateAll();
    });
  });

  function setPropsView(view: "pairs" | "json") {
    propsView = view;
    localStorage.setItem(PROPS_VIEW_KEY, view);
  }

  function setContentView(view: "rendered" | "json") {
    contentView = view;
    localStorage.setItem(CONTENT_VIEW_KEY, view);
  }

  function formatPropValue(value: unknown): string {
    if (value === null || value === undefined) return "-";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean")
      return String(value);
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  function inlineText(inline: Inline): string {
    if (typeof inline === "string") return inline;
    if (
      Array.isArray(inline) &&
      inline.length >= 2 &&
      typeof inline[1] === "string"
    ) {
      return inline[1];
    }
    return "";
  }

  function mixedPartText(part: unknown): string {
    if (typeof part === "string") return part;
    if (Array.isArray(part)) {
      if (part.length >= 2 && typeof part[1] === "string") return part[1];
      return part.map((child) => mixedPartText(child)).join("");
    }
    return "";
  }

  function listItemText(item: unknown): string {
    if (!Array.isArray(item)) return "";
    return item.map((part) => mixedPartText(part)).join("");
  }

  function tableCellText(cell: unknown): string {
    if (!Array.isArray(cell)) return "";
    return cell.map((part) => mixedPartText(part)).join(" ");
  }
</script>

<svelte:head>
  <title>{item.collection} item {item.id} - Contfu Local Store</title>
</svelte:head>

<div class="page-shell space-y-6 p-6">
  <div class="flex items-center justify-between">
    <h1 class="text-xl font-semibold tracking-tight">Item Detail</h1>
    <Button href="/items" variant="ghost" size="sm">Back to items</Button>
  </div>

  <Card.Root>
    <Card.Header>
      <Card.Title>{item.id}</Card.Title>
      <Card.Description>{item.collection}</Card.Description>
    </Card.Header>
    <Card.Content>
      <dl class="grid gap-2 text-sm">
        <div>
          <dt class="text-muted-foreground">ID</dt>
          <dd class="font-mono text-xs">{item.id}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground">Changed At</dt>
          <dd>{item.changedAt}</dd>
        </div>
        {#if itemLocale}
          <div>
            <dt class="text-muted-foreground">Locale</dt>
            <dd>{itemLocale}</dd>
          </div>
        {/if}
      </dl>
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header>
      <div class="flex items-center justify-between gap-2">
        <Card.Title class="text-base">Properties</Card.Title>
        <div class="inline-flex gap-1 rounded-md border p-1">
          <Button
            type="button"
            size="sm"
            variant={propsView === "pairs" ? "secondary" : "ghost"}
            onclick={() => setPropsView("pairs")}
          >
            Key-Value
          </Button>
          <Button
            type="button"
            size="sm"
            variant={propsView === "json" ? "secondary" : "ghost"}
            onclick={() => setPropsView("json")}
          >
            JSON
          </Button>
        </div>
      </div>
    </Card.Header>
    <Card.Content>
      {#if propsView === "pairs"}
        {#if Object.keys(itemProps).length === 0}
          <p class="text-sm text-muted-foreground">No properties available</p>
        {:else}
          <dl class="grid gap-2 text-sm">
            {#each Object.entries(itemProps) as [key, value]}
              <div>
                <dt class="text-muted-foreground">{key}</dt>
                <dd class="wrap-break-words">
                  {#if Array.isArray(value)}
                    <div class="flex flex-col gap-1">
                      {#each value as element}
                        {#if typeof element === "string" && fileMap.has(element)}
                          {@const file = fileMap.get(element)!}
                          <div class="mb-2">
                            {#if file.mediaType === "image"}
                              <img
                                src={`/files/${file.id}.${file.ext}`}
                                alt={key}
                                class="max-h-60 rounded border object-contain"
                                loading="lazy"
                              />
                            {:else if file.mediaType === "video"}
                              <!-- svelte-ignore a11y_media_has_caption -->
                              <video
                                src={`/files/${file.id}.${file.ext}`}
                                controls
                                class="max-h-60 rounded border"
                              ></video>
                            {:else if file.mediaType === "audio"}
                              <audio
                                src={`/files/${file.id}.${file.ext}`}
                                controls
                              ></audio>
                            {:else}
                              {element}
                            {/if}
                            <p class="text-xs text-muted-foreground">
                              {element}
                            </p>
                          </div>
                        {:else if linkedItem(element)}
                          {@const linked = linkedItem(element)!}
                          <HoverCard.Root>
                            <HoverCard.Trigger>
                              <Button
                                variant="link"
                                size="sm"
                                class="h-auto gap-1.5 p-0"
                                href={linkedItemHref(element)}
                              >
                                {@const iconUrl = linkedItemIconUrl(linked)}
                                {#if iconUrl}
                                  <img
                                    src={iconUrl}
                                    alt=""
                                    class="h-4 w-4 rounded object-cover"
                                    loading="lazy"
                                  />
                                {/if}
                                {linkedItemTitle(linked)}
                              </Button>
                            </HoverCard.Trigger>
                            <HoverCard.Content class="text-xs">
                              {@const iconUrl = linkedItemIconUrl(linked)}
                              {#if iconUrl}
                                <img
                                  src={iconUrl}
                                  alt=""
                                  class="mb-2 h-12 w-12 rounded object-cover"
                                  loading="lazy"
                                />
                              {/if}
                              <p class="font-medium">
                                {linkedItemTitle(linked)}
                              </p>
                              <p class="text-muted-foreground">
                                {linked.collection}
                              </p>
                              <p class="mt-1 font-mono text-muted-foreground">
                                {linked.id}
                              </p>
                            </HoverCard.Content>
                          </HoverCard.Root>
                        {:else}
                          <span>{formatPropValue(element)}</span>
                        {/if}
                      {/each}
                    </div>
                  {:else if typeof value === "string" && fileMap.has(value)}
                    {@const file = fileMap.get(value)!}
                    <div>
                      {#if file.mediaType === "image"}
                        <img
                          src={`/files/${file.id}.${file.ext}`}
                          alt={key}
                          class="max-h-60 rounded border object-contain"
                          loading="lazy"
                        />
                      {:else if file.mediaType === "video"}
                        <!-- svelte-ignore a11y_media_has_caption -->
                        <video
                          src={`/files/${file.id}.${file.ext}`}
                          controls
                          class="max-h-60 rounded border"
                        ></video>
                      {:else if file.mediaType === "audio"}
                        <audio src={`/files/${file.id}.${file.ext}`} controls
                        ></audio>
                      {:else}
                        {formatPropValue(value)}
                      {/if}
                      <p class="text-xs text-muted-foreground">{value}</p>
                    </div>
                  {:else if linkedItem(value)}
                    {@const linked = linkedItem(value)!}
                    <HoverCard.Root>
                      <HoverCard.Trigger>
                        <Button
                          variant="link"
                          size="sm"
                          class="h-auto gap-1.5 p-0"
                          href={linkedItemHref(value)}
                        >
                          {@const iconUrl = linkedItemIconUrl(linked)}
                          {#if iconUrl}
                            <img
                              src={iconUrl}
                              alt=""
                              class="h-4 w-4 rounded object-cover"
                              loading="lazy"
                            />
                          {/if}
                          {linkedItemTitle(linked)}
                        </Button>
                      </HoverCard.Trigger>
                      <HoverCard.Content class="text-xs">
                        {@const iconUrl = linkedItemIconUrl(linked)}
                        {#if iconUrl}
                          <img
                            src={iconUrl}
                            alt=""
                            class="mb-2 h-12 w-12 rounded object-cover"
                            loading="lazy"
                          />
                        {/if}
                        <p class="font-medium">{linkedItemTitle(linked)}</p>
                        <p class="text-muted-foreground">{linked.collection}</p>
                        <p class="mt-1 font-mono text-muted-foreground">
                          {linked.id}
                        </p>
                      </HoverCard.Content>
                    </HoverCard.Root>
                  {:else}
                    {formatPropValue(value)}
                  {/if}
                </dd>
              </div>
            {/each}
          </dl>
        {/if}
      {:else}
        <pre class="overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify(
            itemProps,
            null,
            2,
          )}</pre>
      {/if}
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header>
      <div class="flex items-center justify-between gap-2">
        <Card.Title class="text-base">Content</Card.Title>
        <div class="inline-flex gap-1 rounded-md border p-1">
          <Button
            type="button"
            size="sm"
            variant={contentView === "rendered" ? "secondary" : "ghost"}
            onclick={() => setContentView("rendered")}
          >
            Rendered
          </Button>
          <Button
            type="button"
            size="sm"
            variant={contentView === "json" ? "secondary" : "ghost"}
            onclick={() => setContentView("json")}
          >
            JSON
          </Button>
        </div>
      </div>
    </Card.Header>
    <Card.Content>
      {#if item.content && item.content.length > 0}
        {#if contentView === "json"}
          <pre
            class="overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify(
              item.content,
              null,
              2,
            )}</pre>
        {:else}
          <div class="space-y-3 text-sm">
            {#each item.content as block}
              {#if block[0] === "1"}
                <h2 class="text-xl font-semibold">
                  {block[1].map(inlineText).join("")}
                </h2>
              {:else if block[0] === "2"}
                <h3 class="text-lg font-semibold">
                  {block[1].map(inlineText).join("")}
                </h3>
              {:else if block[0] === "3"}
                <h4 class="text-base font-semibold">
                  {block[1].map(inlineText).join("")}
                </h4>
              {:else if block[0] === "p"}
                <p>{block[1].map(inlineText).join("")}</p>
              {:else if block[0] === "q"}
                <blockquote class="border-l-2 pl-3 text-muted-foreground">
                  {#each block[1] as part}
                    {#if typeof part === "string"}
                      <span>{part}</span>
                    {:else if Array.isArray(part)}
                      {#if part[0] === "a"}
                        <a
                          href={typeof part[2] === "string" ? part[2] : undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="underline"
                        >
                          {part[1]}
                        </a>
                      {:else if part[0] === "c" && part.length === 2}
                        <code class="rounded bg-muted px-1 py-0.5 text-xs"
                          >{part[1]}</code
                        >
                      {:else if (part[0] === "b" || part[0] === "i") && part.length === 2}
                        <span>{part[1]}</span>
                      {/if}
                    {/if}
                  {/each}
                </blockquote>
              {:else if block[0] === "c"}
                <pre
                  class="overflow-auto rounded bg-muted p-3 text-xs">{block[2]}</pre>
              {:else if block[0] === "i"}
                <div class="space-y-1">
                  <img
                    src={`/files/${block[1]}`}
                    alt={block[2]}
                    class="max-h-80 rounded border object-contain"
                    loading="lazy"
                  />
                  {#if block[2]}
                    <p class="text-xs text-muted-foreground">{block[2]}</p>
                  {/if}
                </div>
              {:else if block[0] === "u" || block[0] === "o"}
                <div class="pl-4">
                  {#if block[0] === "u"}
                    <ul class="list-disc space-y-1">
                      {#each block.slice(1) as item}
                        <li>{listItemText(item)}</li>
                      {/each}
                    </ul>
                  {:else}
                    <ol class="list-decimal space-y-1">
                      {#each block.slice(1) as item}
                        <li>{listItemText(item)}</li>
                      {/each}
                    </ol>
                  {/if}
                </div>
              {:else if block[0] === "t"}
                <div class="overflow-auto rounded border">
                  <Table.Root class="w-full text-sm">
                    <Table.Body>
                      {#each block[2] as row, rowIdx}
                        <Table.Row class="border-b last:border-b-0 hover:[&,&>svelte-css-wrapper]:[&>th,td]:bg-transparent">
                          {#each row as cell}
                            <Table.Cell class="p-2 align-top">
                              {tableCellText(cell)}
                            </Table.Cell>
                          {/each}
                        </Table.Row>
                      {/each}
                    </Table.Body>
                  </Table.Root>
                </div>
              {:else}
                <pre
                  class="overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify(
                    block,
                    null,
                    2,
                  )}</pre>
              {/if}
            {/each}
          </div>
        {/if}
      {:else}
        <p class="text-sm text-muted-foreground">No content available</p>
      {/if}
    </Card.Content>
  </Card.Root>
</div>
