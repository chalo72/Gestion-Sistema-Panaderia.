@echo off
chcp 65001 >nul
echo ============================================
echo   YA NO SE PUBLICA CON ESTE ARCHIVO
echo ============================================
echo.
echo Ahora Dulce Placer se publica SOLO mezclando
echo a la rama "main" en GitHub. Vercel publica solo.
echo.
echo   1. Trabajamos en una rama (copia de pruebas).
echo   2. Se revisa: tipos, build y pruebas.
echo   3. Boton "Merge pull request" en GitHub.
echo   4. Vercel publica solo en un par de minutos:
echo      https://app-eight-sigma-13.vercel.app/
echo.
echo Por que: publicar a mano subia lo que hubiera en
echo la carpeta (aunque estuviera a medio probar) y
echo pisaba produccion con codigo viejo o sin revisar.
echo.
echo Si de verdad necesitas el modo antiguo, el comando
echo era "npx vercel --prod" desde la RAIZ del proyecto
echo (nunca desde app/) y solo estando en main.
echo ============================================
pause
