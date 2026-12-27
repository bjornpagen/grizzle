||| Compiler source identity stamped into the build snapshot (`compiler/test/snapshot.sh`), recorded in
||| every `reports/<root>/build.json` (`engine` and `bundle`) and in the engine artifact's `engine.json` (`identity`).
module Grizzle.Compile.EngineIdentity

%default total

||| Platform-independent SHA-256 of `compiler/grizzle.ipkg` and every `.idr` file under `compiler/src/`
||| (excluding this stamped module), identifying the compiler build that wrote each `reports/<root>/build.json`.
export
engineIdentity : String
engineIdentity = "dev"
