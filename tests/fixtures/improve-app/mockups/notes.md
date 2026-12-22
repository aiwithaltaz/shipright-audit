# Mockup notes: Quill Chat

## Home

Change: One question box to start with, instead of four equal cards.

Layout: 1

| Pain | Status | How it is fixed, or why it waits |
|---|---|---|
| P02 | Fixed | The heading wraps and stays whole at 390 |

### Motion

| What moves | Trigger | Token |
|---|---|---|
| Recent chats rise in, 30ms apart | The page opens | --motion-base, --ease, --motion-stagger |

## Chat

Change: A Send button next to the message box, on every width.

Layout: 1

Moved here: Tips for asking, from Home. They show while the chat is empty

| Pain | Status | How it is fixed, or why it waits |
|---|---|---|
| P01 | Fixed | Send stands next to the message box |
| P04 | Later | The model picker needs the owner's list of models first |

### Motion

| What moves | Trigger | Token |
|---|---|---|
| Send gives a little | Press | --motion-fast, --ease-spring |

## Library

Change: Search on top of the list, so an old chat is one word away.

Layout: 1, with the short dates of 2

| Pain | Status | How it is fixed, or why it waits |
|---|---|---|
| P03 | Fixed | A search box stands above the list |

### Motion

| What moves | Trigger | Token |
|---|---|---|
| Results rise in, 30ms apart | The list loads | --motion-base, --ease, --motion-stagger |

## Moved off these screens

| Item | From | Goes to |
|---|---|---|
| Settings card | Home | Account menu |
| Storage used | Library | Settings |
