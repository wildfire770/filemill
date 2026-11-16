# Sites to block once FileMill is live

Without a block, many people keep using the outside site they're used to. Block these a few weeks after launch, once FileMill has had time to prove itself, and once anything people really need is either in FileMill or has an approved alternative.

**Start with "warn", then block.** Most web filters and proxies can show a page saying "Please use FileMill: [FileMill address]" with a "Continue anyway" button. Run that for a week, then switch to a full block. Blocking on day one, before people have tried FileMill, makes it the thing that broke their workflow.

Check this list against your own logs first. Your proxy or DNS filter will show which converter sites people here actually use; block those, and don't worry about the rest. Many filters also have a ready-made category for these sites (often called something like "file conversion" or "online storage and file sharing").

## The list

Domains, so the subdomains are blocked too.

**PDF tools**

```
ilovepdf.com
smallpdf.com
sejda.com
pdf2go.com
pdfcandy.com
pdfescape.com
sodapdf.com
pdf24.org
pdfforge.org
online2pdf.com
combinepdf.com
```

**File converters**

```
convertio.co
cloudconvert.com
online-convert.com
zamzar.com
freeconvert.com
convertfiles.com
heictojpg.com
```

**Picture tools**

```
iloveimg.com
tinypng.com
tinyjpg.com
compressjpeg.com
remove.bg
photopea.com
```

Before blocking a site, check nobody depends on it for something FileMill can't do yet: for example editing the text inside a PDF, or filling in forms. (Word, Excel and PowerPoint to PDF works, unless your FileMill image was built without it: check that **Office files to PDF** is on in Convert.) If they do, either keep a licensed tool for those people, or set the advanced editor link in FileMill's Settings tab so FileMill points them to it.

Leave alone any site your company already pays for and has approved (for example Adobe's own sites, if you have Acrobat licences).

## How to block

- **Web proxy or DNS filter** (the usual place). Add the domains to a blocklist, or use the filter's category, with a custom "use FileMill instead" page.
- **Microsoft Defender for Endpoint.** Custom indicators (URLs and domains, action "Warn" then "Block"), or web content filtering.
- **Browser policy**, if you have nothing else. `URLBlocklist` in Edge and Chrome, `WebsiteFilter` in Firefox. These block without a helpful message, so prefer the proxy.

Edge or Chrome, Group Policy or registry (`HKLM\SOFTWARE\Policies\Microsoft\Edge\URLBlocklist`, one numbered string value per site):

```
1 = ilovepdf.com
2 = smallpdf.com
3 = convertio.co
…
```

## After blocking

Keep an eye on [help contact] requests and the Audit log's "Problems" view for a couple of weeks. Each request for something FileMill can't do is a candidate for the backlog.
