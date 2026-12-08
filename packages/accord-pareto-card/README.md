# `@accordmesh/accord-pareto-card`

Drop-in 2-line Web Component (`<accord-pareto-card>`) that renders an interactive 4-objective Pareto frontier scatter plot and clickable Nash Bargaining bundle cards using Shadow DOM and zero external dependencies.

## 2-Line Embed

```html
<script type="module" src="https://accordmesh-hub.vercel.app/vendor/accord-pareto-card/accord-pareto-card.js"></script>
<accord-pareto-card data-title="Coalition Pareto Frontier"></accord-pareto-card>
```

Set `.result = paretoResult` from `@accordmesh/pareto-arbiter` and listen for `accord-select-bundle`:

```js
const card = document.querySelector("accord-pareto-card");
card.result = paretoResult;
card.addEventListener("accord-select-bundle", (e) => {
  console.log("Selected bundle:", e.detail.bundleId);
});
```

## License

MIT
