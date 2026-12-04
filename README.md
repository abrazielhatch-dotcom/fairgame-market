# FairGame Labor Market Explorer

The standalone site uses public agency estimates from the Bureau of Labor Statistics and Bureau of Economic Analysis. The source links are in the website footer. Federal source statistics are public-domain data under the agencies' published policies. The release assets contain statistical extracts without agency emblems or third-party illustrations.

Open a local HTTP server with `python -m http.server 8000` to test. The browser must support native gzip decompression. The site loads only the catalog and data shards needed for the selected comparison.

For GitHub Pages, publish the repository root from the default branch. Preserve the `data` folder and the `.nojekyll` file. Once published, test the site without signing in and link its URL from FairGame's welcome page.
