<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    options: readonly string[]
    label?: string
    disabled?: boolean
    invalid?: boolean
    placeholder?: string
  }>(),
  {
    label: 'Country',
    disabled: false,
    invalid: false,
    placeholder: 'Select a country',
  },
)

const model = defineModel<string>({ default: '' })
const emit = defineEmits<{ blur: [] }>()

const open = ref(false)
const query = ref('')
const activeIndex = ref(-1)
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const search = ref<HTMLInputElement | null>(null)

const listboxId = computed(() => `${props.id ?? 'country-select'}-listbox`)

/**
 * A stored value that predates the list (an ISO code, a country we no longer
 * offer) must never be silently dropped: show it as the first option.
 */
const options = computed(() => {
  const all = [...props.options]
  if (model.value && !all.includes(model.value)) all.unshift(model.value)
  return all
})

const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return options.value
  return options.value.filter((option) => option.toLowerCase().includes(term))
})

const displayValue = computed(() => model.value || props.placeholder)

/** The trigger's accessible name carries the field label and current value. */
const triggerLabel = computed(() => `${props.label}, ${displayValue.value}`)

const activeOptionId = computed(() =>
  activeIndex.value >= 0 && filtered.value.length > 0
    ? optionId(activeIndex.value)
    : undefined,
)

function optionId(index: number): string {
  return `${listboxId.value}-option-${index}`
}

async function openMenu(): Promise<void> {
  if (props.disabled || open.value) return
  open.value = true
  query.value = ''
  activeIndex.value = Math.max(0, filtered.value.indexOf(model.value))
  await nextTick()
  search.value?.focus()
}

function close(restoreFocus = false): void {
  if (!open.value) return
  open.value = false
  emit('blur')
  if (restoreFocus) trigger.value?.focus()
}

function toggleMenu(): void {
  if (open.value) close()
  else void openMenu()
}

function select(option: string): void {
  model.value = option
  open.value = false
  trigger.value?.focus()
  emit('blur')
}

function clear(): void {
  model.value = ''
  open.value = false
  trigger.value?.focus()
  emit('blur')
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    close(true)
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = Math.min(activeIndex.value + 1, filtered.value.length - 1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, 0)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    const option = filtered.value[activeIndex.value]
    if (option) select(option)
  }
}

/** Escape works wherever focus sits inside the popup, including the trigger. */
function onRootKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !open.value) return
  event.preventDefault()
  event.stopPropagation()
  close(true)
}

/** Close as soon as focus leaves the whole widget, e.g. on Tab. */
function onFocusOut(event: FocusEvent): void {
  if (!open.value) return
  const next = event.relatedTarget
  if (next instanceof Node) {
    if (!root.value?.contains(next)) close()
    return
  }
  // Some browsers report a null relatedTarget while focus is moving within
  // the widget; check the settled focus target before closing.
  window.setTimeout(() => {
    const active = document.activeElement
    if (!root.value || !active || !root.value.contains(active)) close()
  }, 0)
}

function onDocumentPointerDown(event: MouseEvent): void {
  if (!open.value) return
  const target = event.target
  if (root.value && target instanceof Node && !root.value.contains(target)) {
    close()
  }
}

watch(
  query,
  () => {
    activeIndex.value = 0
  },
  { flush: 'sync' },
)

onMounted(() => {
  document.addEventListener('mousedown', onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
})
</script>

<template>
  <div ref="root" class="relative" @focusout="onFocusOut" @keydown="onRootKeydown">
    <button
      v-bind="$attrs"
      :id="id"
      ref="trigger"
      type="button"
      class="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border bg-surface px-4 py-3 pr-12 text-left text-base shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] transition duration-150 ease-out hover:border-muted/45 focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60"
      :class="
        invalid
          ? 'border-danger/65 focus:border-danger focus:ring-danger/15'
          : 'border-hairline focus:border-brand focus:ring-brand/15'
      "
      :disabled="disabled"
      :aria-label="triggerLabel"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-controls="listboxId"
      :aria-invalid="invalid || undefined"
      @click="toggleMenu"
      @keydown.enter.prevent="openMenu"
      @keydown.space.prevent="openMenu"
      @keydown.down.prevent="openMenu"
    >
      <span class="truncate" :class="model ? 'text-body' : 'text-muted'">{{ displayValue }}</span>
      <svg
        class="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted transition-transform duration-200"
        :class="open ? 'rotate-180' : ''"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <Transition name="fade">
      <div
        v-if="open"
        class="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border border-hairline bg-surface shadow-float"
      >
        <div class="border-b border-hairline p-2">
          <input
            ref="search"
            v-model="query"
            type="text"
            role="combobox"
            class="min-h-11 w-full rounded-lg border border-hairline bg-surface-soft px-3 text-base text-body placeholder:text-muted focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
            placeholder="Search countries"
            :aria-label="`Search ${label.toLowerCase()} options`"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            :aria-expanded="open"
            :aria-controls="listboxId"
            :aria-activedescendant="activeOptionId"
            autocomplete="off"
            @keydown="onSearchKeydown"
          />
        </div>

        <ul
          :id="listboxId"
          role="listbox"
          :aria-label="label"
          class="max-h-64 overflow-y-auto p-1"
        >
          <li
            v-for="(option, index) in filtered"
            :id="optionId(index)"
            :key="option"
            role="option"
            :aria-selected="option === model"
            class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm transition-colors"
            :class="
              index === activeIndex
                ? 'bg-brand-soft font-semibold text-brand-strong dark:text-brand'
                : 'text-body hover:bg-surface-soft'
            "
            @click="select(option)"
            @mousemove="activeIndex = index"
          >
            <span class="truncate">{{ option }}</span>
            <svg
              v-if="option === model"
              class="h-4 w-4 shrink-0 text-brand-strong dark:text-brand"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m5 13 4 4L19 7" />
            </svg>
          </li>
          <li
            v-if="filtered.length === 0"
            role="presentation"
            class="px-3 py-4 text-sm text-muted"
          >
            No countries match “{{ query.trim() }}”.
          </li>
        </ul>

        <div v-if="model" class="border-t border-hairline p-2">
          <button
            type="button"
            class="flex min-h-11 w-full items-center rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-soft hover:text-body"
            @click="clear"
          >
            Clear selection
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
