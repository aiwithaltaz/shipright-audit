# UX plan: Quill Chat

## Now

```mermaid
flowchart LR
  Home --> Chat
  Home --> Library --> Chat
  Home --> Settings
```

## New

```mermaid
flowchart LR
  Home[Home: ask here] --> Chat
  Library[Library: search on top] --> Chat
```

## Changes

| Change | Why | Screens |
|---|---|---|
| Home is one question box | P02, O02 | Home |
| Send stands next to the message box | P01 | Chat |
| Search on top of the list | P03, O01 | Library |

## Core jobs

| Job | Steps now | Steps new | New flow |
|---|---|---|---|
| Start a chat about a file | 5 | 3 | Home, type, send |
| Find an old chat | 3 | 2 | Library, search |
