import {defineConfig} from "@playwright/test";
export default defineConfig({
  testDir:".",
  testMatch:"*.spec.mjs",
  outputDir:"../../test-results",
  workers:1,
  use:{browserName:"chromium",baseURL:"http://127.0.0.1:8000",viewport:{width:1280,height:900},screenshot:"only-on-failure",trace:"retain-on-failure"},
  webServer:{command:"python3 -m http.server 8000 --bind 127.0.0.1 --directory web",url:"http://127.0.0.1:8000",cwd:process.cwd(),reuseExistingServer:false,timeout:30000}
});
