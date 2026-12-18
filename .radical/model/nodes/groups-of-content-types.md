---
id: "75804363-0977-429a-b291-c49a3d291f02"
type: "requirement"
label: "Groups of content types"
action: "let any content type allow that whole group as children (such as \"widget\") by writing \"@<group>\" in its \"children\", in validation, the Studio, the MCP server and the CLI alike"
ears_type: "optional"
feature: "a content type names a group (\"group\")"
rationale: "Six containers allowing the same eleven widgets is one rule, not sixty-six. The names \"group\" and \"@<group>\" in the metamodel files, written in the content type's existing \"children\" list, are the model's decision."
---
