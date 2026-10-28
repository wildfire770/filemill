# Browser favourites policy

Put FileMill in everyone's favourites bar, so nobody has to remember the address. Each browser has a "managed favourites" policy for this. People can't delete a managed favourite, and it updates if you change the address later.

The examples below add a folder called **Company tools** with FileMill in it. Change the name and address to suit. Leave `toplevel_name` out to put the favourite straight on the bar.

## Microsoft Edge

Policy: **Configure favorites** (`ManagedFavorites`), in Group Policy under *Computer Configuration → Administrative Templates → Microsoft Edge*, or in Intune under *Settings catalog → Microsoft Edge*. The value is one line of JSON:

```json
[{"toplevel_name": "Company tools"}, {"name": "FileMill", "url": "https://filemill.corp.example.com/"}]
```

The same thing as a registry value (string, `REG_SZ`):

```
HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Microsoft\Edge
  ManagedFavorites = [{"toplevel_name": "Company tools"}, {"name": "FileMill", "url": "https://filemill.corp.example.com/"}]
```

To make sure people can see it, also turn on **Enable favorites bar** (`FavoritesBarEnabled`).

## Google Chrome

Policy: **Managed Bookmarks** (`ManagedBookmarks`), in Group Policy under *Google Chrome* (from Google's ADMX templates), or in the Google Admin console. The JSON is the same as Edge's:

```json
[{"toplevel_name": "Company tools"}, {"name": "FileMill", "url": "https://filemill.corp.example.com/"}]
```

Registry: `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome`, string value `ManagedBookmarks`. To show the bar, turn on **Show the bookmark bar** (`BookmarkBarEnabled`).

## Mozilla Firefox

Policy: **Managed Bookmarks** (`ManagedBookmarks`), from the Firefox ADMX templates or in `policies.json`:

```json
{
  "policies": {
    "ManagedBookmarks": [
      {"toplevel_name": "Company tools"},
      {"name": "FileMill", "url": "https://filemill.corp.example.com/"}
    ]
  }
}
```

## Before you push it

- Roll it out to a pilot group first, and check the favourite opens FileMill, not a certificate warning.
- If FileMill is also on the intranet home page, link to the same address so people see one name everywhere.
