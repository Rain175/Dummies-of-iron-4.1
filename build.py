# Builds the single-file page: bundles js/ into one inline script and inlines styles.css.
# The published artifact can only load scripts from CDNs, so everything goes inline.
import re, subprocess, pathlib, sys
root = pathlib.Path(__file__).parent
esbuild = "/home/claude/rigged-voting/node_modules/.bin/esbuild"
out = root / "build"
out.mkdir(exist_ok=True)
bundle = subprocess.run([esbuild, str(root / "js/app.js"), "--bundle", "--format=iife",
                         "--target=es2020", "--minify-whitespace", "--log-level=warning"],
                        capture_output=True, text=True, check=True).stdout
if "</script" in bundle.lower():
    sys.exit("bundle contains a closing script tag")
css = (root / "styles.css").read_text()
html = (root / "index.html").read_text()
html = re.sub(r"<!doctype html>\s*<html[^>]*>\s*<head>\s*<meta charset=\"utf-8\">\s*<meta name=\"viewport\"[^>]*>\s*", "", html, flags=re.I)
html = re.sub(r"\s*</head>\s*<body>\s*", "\n", html, flags=re.I)
html = re.sub(r"\s*</body>\s*</html>\s*$", "\n", html, flags=re.I)
html = html.replace('<link rel="stylesheet" href="styles.css">', "<style>\n" + css + "\n</style>")
html = html.replace('<script type="module" src="js/app.js"></script>', "<script>\n" + bundle + "\n</script>")
assert "js/app.js" not in html and "styles.css" not in html, "unreplaced asset reference"
(out / "fragment.html").write_text(html)
wrapper = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>\n'
(out / "local.html").write_text(wrapper)
print("fragment bytes:", len(html.encode()), "bundle bytes:", len(bundle.encode()))
