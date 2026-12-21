import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests/e2e',workers:1,retries:0,timeout:180000,reporter:[['list'],['json',{outputFile:process.env.AEGIS_BROWSER_RESULTS??'docs/testing/results/browser.json'}]],use:{actionTimeout:10000,
 baseURL:'https://localhost:'+(process.env.AEGIS_PORT??'8744'),ignoreHTTPSErrors:true,launchOptions:process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{},
 screenshot:'only-on-failure',trace:'off'
}});
